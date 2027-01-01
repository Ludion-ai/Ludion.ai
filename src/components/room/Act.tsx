import type { Act as Spec } from '../../room/thing';
import { RulerBar } from './RulerBar';

/** 部屋の下に出す物：つまみ、押す所、その両方。 */
export function Act({ act }: { act: Spec | null }) {
  if (!act) return null;
  const { ruler, key } = act;
  return (
    <div className="room-act">
      {ruler && <RulerBar spec={ruler} />}
      {key && (
        <div className="room-offer">
          <button type="button" className="room-key" aria-busy={key.busy || undefined} disabled={key.busy} onClick={key.press}>
            {key.label}
          </button>
          <small>{key.note}</small>
        </div>
      )}
    </div>
  );
}
