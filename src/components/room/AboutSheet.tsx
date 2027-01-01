import { Link } from 'react-router';
import { useCopy } from '../../hooks/useCopy';
import { useMe } from '../../hooks/useMe';
import { room } from '../../room/room';
import { LanguageLink } from '../LanguageLink';
import { LudionMark } from '../LudionMark';
import { Sheet } from './Sheet';
import { useScreen } from './useRoom';

/** 印を押すと出る紙。Ludion は何か、今どこまで来たか、作らない物。下に、サイトの情報。 */
export function AboutSheet() {
  const copy = useCopy();
  const { sheet } = useScreen();
  const { operator } = useMe();
  const text = copy.room.sheet;
  return (
    <Sheet label={copy.room.about} open={sheet === 'about'} onClose={() => room.sheet(null)} className="room-about">
      <LudionMark />
      <h2>
        {text.title.map((line) => (
          <span key={line}>{line}</span>
        ))}
      </h2>
      <p>{text.lead}</p>
      <p>{text.now}</p>
      <p>{text.shapes}</p>
      <p>{text.limits}</p>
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
        {operator && (
          <Link to="/admin" reloadDocument>
            {copy.ops.link}
          </Link>
        )}
      </nav>
    </Sheet>
  );
}
