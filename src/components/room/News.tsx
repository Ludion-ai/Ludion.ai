import { room } from '../../room/room';
import { useScreen } from './useRoom';

/** ほかの画面にいる時の知らせ。押すと、その物の部屋へ。 */
export function News() {
  const { news } = useScreen();
  return (
    <div aria-live="polite" className="room-bell">
      {news && (
        <button
          key={news.text}
          type="button"
          className="room-news"
          onClick={() => {
            room.hush();
            room.go(news.thing);
          }}
        >
          {news.text}
        </button>
      )}
    </div>
  );
}
