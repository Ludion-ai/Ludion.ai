// 中の画面の印。線だけで描く（24 の枠）。意味は、押す所の名前（aria-label）が持つ。

const PATHS = {
  back: 'M14.5 5 7.5 12l7 7',
  next: 'M9.5 5l7 7-7 7',
  up: 'M12 19V5.6M5.8 11.6 12 5.4l6.2 6.2',
  make: 'M12 4.6v14.8M4.6 12h14.8',
  mine: 'M12 3.2 19.6 7.5v9L12 20.8 4.4 16.5v-9zM4.6 7.7 12 11.9l7.4-4.2M12 11.9v8.7',
  find: 'M10.7 4.2a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13M15.6 15.6l4.6 4.6',
  person: 'M12 4.4a3.7 3.7 0 1 1 0 7.4 3.7 3.7 0 0 1 0-7.4M4.9 19.9c.6-3.5 3.4-5.4 7.1-5.4s6.5 1.9 7.1 5.4',
  more: 'M5.6 12h.01M12 12h.01M18.4 12h.01',
  close: 'M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6',
  done: 'M5 12.6l4.6 4.6L19.2 7.4',
  size: 'M2.74 15.32L15.32 2.74A1.3 1.3 0 0 1 17.16 2.74L21.26 6.84A1.3 1.3 0 0 1 21.26 8.68L8.68 21.26A1.3 1.3 0 0 1 6.84 21.26L2.74 17.16A1.3 1.3 0 0 1 2.74 15.32M5 13.48L6.84 15.32M7.83 10.66L10.44 13.27M10.66 7.83L12.49 9.67M13.48 5L16.1 7.62',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="room-icon" data-icon={name}>
      <path d={PATHS[name]} pathLength={name === 'done' ? 1 : undefined} />
    </svg>
  );
}
