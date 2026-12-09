import zlib from "node:zlib";
import { VaultValidationError } from "./errors";

const MAX_UNCOMPRESSED_ENTRY_BYTES = 25 * 1024 * 1024;
const MAX_TOTAL_UNCOMPRESSED_BYTES = 120 * 1024 * 1024;

export function createZipArchive(entries: Record<string, Buffer | string>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let localOffset = 0;
  const names = Object.keys(entries).sort();

  for (const rawName of names) {
    const normalizedName = rawName.replace(/\\/g, "/").replace(/^\/+/, "");
    if (!normalizedName || normalizedName.includes("..")) continue;
    const nameBuf = Buffer.from(normalizedName, "utf-8");
    const rawBuf = Buffer.isBuffer(entries[rawName])
      ? (entries[rawName] as Buffer)
      : Buffer.from(String(entries[rawName]), "utf-8");

    const crc = zlib.crc32(rawBuf) >>> 0;
    const useDeflate = rawBuf.length > 0;
    const compBuf = useDeflate ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const method = useDeflate ? 8 : 0;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x0021, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x0021, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(localOffset, 42);

    centralParts.push(centralHeader, nameBuf);
    localOffset += localHeader.length + nameBuf.length + compBuf.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const entryCount = centralParts.length / 2;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entryCount, 8);
  eocd.writeUInt16LE(entryCount, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralBuf, eocd]);
}

export function extractZipArchive(zipBuf: Buffer): Record<string, Buffer> {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22) {
    throw new VaultValidationError("Arquivo ZIP inválido ou vazio.");
  }
  const minSearch = Math.max(0, zipBuf.length - 65557);
  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= minSearch; i--) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new VaultValidationError("Cabeçalho EOCD do arquivo ZIP não encontrado.");
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const cdOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const out: Record<string, Buffer> = {};
  let pos = cdOffset;
  let totalBytes = 0;

  for (let idx = 0; idx < totalEntries; idx++) {
    if (pos + 46 > zipBuf.length || zipBuf.readUInt32LE(pos) !== 0x02014b50) {
      throw new VaultValidationError("Diretório central do ZIP corrompido.");
    }
    const method = zipBuf.readUInt16LE(pos + 10);
    const expectedCrc = zipBuf.readUInt32LE(pos + 16) >>> 0;
    const compSize = zipBuf.readUInt32LE(pos + 20);
    const uncompSize = zipBuf.readUInt32LE(pos + 24);
    const nameLen = zipBuf.readUInt16LE(pos + 28);
    const extraLen = zipBuf.readUInt16LE(pos + 30);
    const commentLen = zipBuf.readUInt16LE(pos + 32);
    const localOffset = zipBuf.readUInt32LE(pos + 42);

    const rawName = zipBuf
      .subarray(pos + 46, pos + 46 + nameLen)
      .toString("utf-8")
      .replace(/\\/g, "/");
    pos += 46 + nameLen + extraLen + commentLen;

    if (!rawName || rawName.endsWith("/")) continue;
    const cleanName = rawName.replace(/^\/+/, "");
    if (cleanName.split("/").some((seg) => seg === "..")) {
      throw new VaultValidationError(`Caminho inseguro no ZIP: ${rawName}`);
    }
    if (uncompSize > MAX_UNCOMPRESSED_ENTRY_BYTES) {
      throw new VaultValidationError(`Arquivo excede limite permitido no ZIP: ${cleanName}`);
    }
    totalBytes += uncompSize;
    if (totalBytes > MAX_TOTAL_UNCOMPRESSED_BYTES) {
      throw new VaultValidationError("Conteúdo descompactado excede o limite de segurança.");
    }

    if (localOffset + 30 > zipBuf.length || zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new VaultValidationError("Cabeçalho local do ZIP corrompido.");
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compSlice = zipBuf.subarray(dataStart, dataStart + compSize);

    let rawData: Buffer;
    if (method === 0) {
      rawData = Buffer.from(compSlice);
    } else if (method === 8) {
      rawData = zlib.inflateRawSync(compSlice, {
        maxOutputLength: MAX_UNCOMPRESSED_ENTRY_BYTES,
      });
    } else {
      throw new VaultValidationError(`Método de compressão ZIP não suportado (${method}).`);
    }

    if (rawData.length !== uncompSize || (zlib.crc32(rawData) >>> 0) !== expectedCrc) {
      throw new VaultValidationError(`Falha de integridade CRC32 em ${cleanName}.`);
    }
    out[cleanName] = rawData;
  }

  return out;
}
