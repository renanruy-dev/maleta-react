import { useEffect, useState } from "react";
import { Avatar, type AvatarProps } from "./Component";
import { AvatarLabelGroup } from "./avatar-extras";
import { AvatarAddButton, AvatarCompanyIcon } from "./base-components";

function makeMonogramSvg(bg1: string, bg2: string, text: string): string {
  return (
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="${bg1}"/>
            <stop offset="100%" stop-color="${bg2}"/>
          </linearGradient>
        </defs>
        <rect width="128" height="128" fill="url(#g)"/>
        <circle cx="96" cy="24" r="36" fill="white" fill-opacity="0.14"/>
        <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="white" font-family="Inter,system-ui,sans-serif" font-size="44" font-weight="600" letter-spacing="-1">${text}</text>
      </svg>`
    )
  );
}

const COMPANY_ICON_SVG =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40">
      <rect width="40" height="40" rx="20" fill="#7F56D9"/>
      <path d="M20 9l9 5-9 5-9-5 9-5zm-9 10.5l9 5 9-5M11 25.5l9 5 9-5" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </svg>`
  );

const PHOTO_OLIVIA =
  "https://www.untitledui.com/images/avatars/olivia-rhye?fm=webp&q=80";
const PHOTO_PHOENIX =
  "https://www.untitledui.com/images/avatars/phoenix-baker?fm=webp&q=80";
const PHOTO_LANA =
  "https://www.untitledui.com/images/avatars/lana-steiner?fm=webp&q=80";
const PHOTO_DEMI =
  "https://www.untitledui.com/images/avatars/demi-wilkinson?fm=webp&q=80";

const FALLBACK_A = makeMonogramSvg("#7F56D9", "#42307D", "OR");
const FALLBACK_B = makeMonogramSvg("#0EA5E9", "#1D4ED8", "PB");
const FALLBACK_C = makeMonogramSvg("#EC4899", "#9D174D", "LS");

export interface PreviewProps {
  isAutoDemo?: boolean;
  customProps?: AvatarProps;
}

export default function Preview({ isAutoDemo = false, customProps }: PreviewProps) {
  const [pulseOnline, setPulseOnline] = useState(true);
  const [addedCount, setAddedCount] = useState(5);

  useEffect(() => {
    if (!isAutoDemo) return;
    const timer = setInterval(() => {
      setPulseOnline((prev) => !prev);
    }, 1200);
    return () => clearInterval(timer);
  }, [isAutoDemo]);

  const demoStatus: "online" | "offline" = isAutoDemo
    ? pulseOnline
      ? "online"
      : "offline"
    : customProps?.status ?? "online";

  return (
    <div className="p-8 flex flex-col items-center gap-7 max-w-2xl mx-auto">
      {/* Tamanhos e estados Untitled UI */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Avatar size="xs" src={PHOTO_OLIVIA} alt="Olivia Rhye" initials="OR" />
        <Avatar size="sm" src={PHOTO_PHOENIX} alt="Phoenix Baker" initials="PB" status="online" />
        <Avatar size="md" src={PHOTO_LANA} alt="Lana Steiner" initials="LS" verified />
        <Avatar
          size="lg"
          src={PHOTO_OLIVIA}
          alt="Olivia Rhye"
          initials="OR"
          status={demoStatus}
          border
          {...customProps}
        />
        <Avatar
          size="xl"
          src={PHOTO_DEMI}
          alt="Demi Wilkinson"
          initials="DW"
          badge={<AvatarCompanyIcon src={COMPANY_ICON_SVG} alt="Layers" />}
        />
        <Avatar size="2xl" initials="OR" count={3} border />
      </div>

      {/* Placeholders e iniciais */}
      <div className="flex flex-wrap items-center justify-center gap-4">
        <Avatar size="md" initials="OR" />
        <Avatar size="md" alt="Placeholder" />
        <Avatar size="md" initials="UI" rounded={false} border />
        <Avatar size="md" src={FALLBACK_A} status="offline" />
        <Avatar size="md" src={FALLBACK_B} verified />
        <Avatar size="md" src={FALLBACK_C} count={1} />
      </div>

      {/* Label Group + Avatar Group Stack */}
      <div className="flex flex-wrap items-center justify-center gap-8">
        <AvatarLabelGroup
          size="md"
          src={PHOTO_OLIVIA}
          alt="Olivia Rhye"
          initials="OR"
          title="Olivia Rhye"
          subtitle="olivia@untitledui.com"
        />

        <div className="flex items-center gap-2">
          <div className="flex -space-x-2">
            <Avatar className="ring-[1.5px] ring-bg-primary" size="sm" src={PHOTO_OLIVIA} initials="OR" alt="Olivia Rhye" />
            <Avatar className="ring-[1.5px] ring-bg-primary" size="sm" src={PHOTO_PHOENIX} initials="PB" alt="Phoenix Baker" />
            <Avatar className="ring-[1.5px] ring-bg-primary" size="sm" src={PHOTO_LANA} initials="LS" alt="Lana Steiner" />
            <Avatar className="ring-[1.5px] ring-bg-primary" size="sm" src={PHOTO_DEMI} initials="DW" alt="Demi Wilkinson" />
            <Avatar
              className="ring-[1.5px] ring-bg-primary"
              size="sm"
              initials={`+${addedCount}`}
            />
          </div>
          <AvatarAddButton
            size="sm"
            title="Adicionar usuário"
            onClick={() => setAddedCount((c) => c + 1)}
          />
        </div>
      </div>
    </div>
  );
}
