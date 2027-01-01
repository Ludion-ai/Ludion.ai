import type { MouseEvent } from 'react';
import { Link } from 'react-router';
import { useCopy } from '../../hooks/useCopy';
import type { ViewName } from '../../room/room';
import { Icon } from './icons';

const TABS = ['mine', 'home', 'find'] as const;
export type Tab = (typeof TABS)[number];

/** 下のボタン。アイコンだけ。PC では左のふちに、たてに並び、指すと名前が出る。 */
export function Tabs({ view, home }: { view: ViewName; home: string }) {
  const text = useCopy().room.nav;
  const places: Record<Tab, { to: string; label: string; icon: 'mine' | 'make' | 'find' }> = {
    mine: { to: '/requests', label: text.mine, icon: 'mine' },
    home: { to: home, label: text.make, icon: 'make' },
    find: { to: '/made', label: text.find, icon: 'find' },
  };
  const at = TABS.findIndex((tab) => tab === view);
  const stay = (event: MouseEvent, tab: Tab) => {
    if (tab === view) event.preventDefault();
  };
  return (
    <nav className="room-tabs" aria-label={text.label} inert={view === 'room'} style={{ '--at': Math.max(0, at) }}>
      {at >= 0 && <i className="room-lens" aria-hidden="true" />}
      {TABS.map((tab) => {
        const { to, label, icon } = places[tab];
        return (
          <Link key={tab} to={to} aria-label={label} aria-current={tab === view ? 'page' : undefined} onClick={(event) => stay(event, tab)}>
            <Icon name={icon} />
          </Link>
        );
      })}
    </nav>
  );
}
