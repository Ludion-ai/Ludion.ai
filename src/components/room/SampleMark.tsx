import { useCopy } from '../../hooks/useCopy';
import { useScreen, useShelf } from './useRoom';

/** 見本の印。今見ている物が見本の時だけ出す。一覧では、全部が見本の時（混ざっている時は、1つずつに付く） */
export function SampleMark() {
  const { view, thing, found } = useScreen();
  const { things } = useShelf();
  const on = view === 'room' ? thing?.sample : view === 'find' ? found?.sample : view === 'mine' && things.length > 0 && things.every((one) => one.sample);
  return on ? <Sample /> : null;
}

export function Sample() {
  return <em className="room-sample">{useCopy().room.sample}</em>;
}
