import { useState } from "react";

const styles = `
.sw-wrap{display:inline-flex;align-items:center;gap:.75rem;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#f5f5f7}
.sw-track{position:relative;flex-shrink:0;width:3.25rem;height:1.875rem;padding:0;border:none;border-radius:999px;
  cursor:pointer;background:rgba(255,255,255,.12);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12);
  transition:background .3s ease,box-shadow .3s ease}
.sw-track[aria-checked="true"]{background:linear-gradient(135deg,#7c5cff,#38bdf8);
  box-shadow:0 0 20px -4px rgba(124,92,255,.7)}
.sw-thumb{position:absolute;top:.1875rem;left:.1875rem;width:1.5rem;height:1.5rem;border-radius:50%;
  background:#fff;box-shadow:0 2px 6px rgba(0,0,0,.3);
  transition:transform .35s cubic-bezier(.3,.7,.4,1.3)}
.sw-track[aria-checked="true"] .sw-thumb{transform:translateX(1.375rem)}
.sw-track:hover:not(:disabled){box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
.sw-track:focus-visible{outline:2px solid #a78bfa;outline-offset:3px}
.sw-track:disabled{opacity:.45;cursor:not-allowed}
.sw-label{font-size:.95rem;user-select:none;cursor:pointer}
.sw-wrap:has(.sw-track:disabled) .sw-label{opacity:.45;cursor:not-allowed}
@media (prefers-reduced-motion:reduce){.sw-track,.sw-thumb{transition:none}}
`;

export default function Switch({
  checked,              // valor controlado (opcional)
  defaultChecked = false, // valor inicial quando não é controlado
  onChange,             // (novoValor: boolean) => void
  label,
  disabled = false,
}) {
  const [internal, setInternal] = useState(defaultChecked);
  const isControlled = checked !== undefined;
  const on = isControlled ? checked : internal;

  const toggle = () => {
    if (disabled) return;
    const next = !on;
    if (!isControlled) setInternal(next);
    onChange?.(next);
  };

  return (
    <>
      <style>{styles}</style>
      <div className="sw-wrap">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={label}
          disabled={disabled}
          onClick={toggle}
          className="sw-track"
        >
          <span className="sw-thumb" />
        </button>
        {label && (
          <span className="sw-label" onClick={toggle}>
            {label}
          </span>
        )}
      </div>
    </>
  );
}