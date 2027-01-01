import { useId } from 'react';
import { useCopy } from '../../hooks/useCopy';
import { feel } from '../../room/feel';
import { LAMPS, setLamp } from '../../room/lamp';
import { Icon } from './icons';
import { useLamp } from './useLight';

const SIGNS = { on: 'sun', auto: 'device', off: 'moon' } as const;

/** 部屋の明かり。つける、端末に合わせる、消す。選ぶと、紙の後ろの部屋まで、いっしょに変わる */
export function LampPick() {
  const words = useCopy().room.you.lamp;
  const now = useLamp();
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className="room-row">
      <span id={id}>{words.label}</span>
      <div className="room-lamp">
        {LAMPS.map((one) => (
          <label key={one} title={words[one]}>
            <input
              type="radio"
              name={id}
              aria-label={words[one]}
              checked={one === now}
              onChange={() => {
                setLamp(one);
                feel('press');
              }}
            />
            <Icon name={SIGNS[one]} />
          </label>
        ))}
      </div>
    </div>
  );
}
