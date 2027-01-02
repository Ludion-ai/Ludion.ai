import { Link, Outlet, useLocation } from 'react-router';
import { useCopy } from '../../hooks/useCopy';
import { useMe } from '../../hooks/useMe';
import { LanguageLink } from '../LanguageLink';
import { LudionMark } from '../LudionMark';
import { Icon } from './icons';
import { useLight } from './useLight';

/** 1つ上の画面 */
const UP: Record<string, string> = { '/account/delete': '/account', '/admin/wants': '/admin', '/admin/products': '/admin' };

/** ふつうのページ（ログイン、退会、運営、サイトの情報）の骨組み。戻る、中身、サイトの情報。 */
export function PageShell() {
  const copy = useCopy();
  const { pathname } = useLocation();
  const { operator } = useMe();
  useLight();
  return (
    <div className="room-page">
      <header>
        <Link to={UP[pathname] ?? '/'} reloadDocument className="room-round" aria-label={copy.room.back}>
          <Icon name="back" />
        </Link>
      </header>
      <main>
        <Outlet />
      </main>
      <footer>
        <LudionMark />
        <nav aria-label={copy.siteInfo.label}>
          <Link to="/about" reloadDocument>
            {copy.siteInfo.about}
          </Link>
          <Link to="/terms" reloadDocument>
            {copy.siteInfo.terms}
          </Link>
          <Link to="/privacy" reloadDocument>
            {copy.siteInfo.privacy}
          </Link>
          <LanguageLink className="" />
          {operator && !pathname.startsWith('/admin') && (
            <Link to="/admin" reloadDocument data-ops-link>
              {copy.ops.link}
            </Link>
          )}
        </nav>
      </footer>
    </div>
  );
}
