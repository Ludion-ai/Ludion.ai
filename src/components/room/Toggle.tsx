import { useState } from 'react';

/** 入れる、切る。値は、渡した側が持つ（この端末の設定など）。 */
export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const [shown, setShown] = useState(on);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      className="room-row"
      onClick={() => {
        setShown(!shown);
        onChange(!shown);
      }}
    >
      <span>{label}</span>
      <i className="room-switch" aria-hidden="true" />
    </button>
  );
}
