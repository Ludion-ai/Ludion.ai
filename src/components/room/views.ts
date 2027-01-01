import type { ViewName } from '../../room/room';

/** 道（言語のない道）から、画面を決める。下のボタンで行き来する3つと、物の部屋 */
export function viewOf(path: string): ViewName {
  if (path === '/' || path === '/home') return 'home';
  if (path === '/requests') return 'mine';
  return path === '/made' ? 'find' : 'room';
}
