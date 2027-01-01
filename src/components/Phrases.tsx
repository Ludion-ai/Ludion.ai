/**
 * 句の切れ目でだけ折り返す題。
 * 句の終わりの空白（英語）は、句の外に出す。句の中に置くと、行の中でも消えて、次の句とくっつくため。
 */
export function Phrases({ phrases }: { phrases: readonly string[] }) {
  return (
    <>
      {phrases.map((phrase) => [
        <span key={phrase} className="inline-block">
          {phrase.trimEnd()}
        </span>,
        phrase.endsWith(' ') ? ' ' : null,
      ])}
    </>
  );
}

/** 準備中のページで使う題と説明の幅。 */
export const STAGE_TITLE = 'text-display-sm font-bold md:text-hero lg:text-display xl:text-mega';
export const LEAD = 'max-w-[35em] text-read md:text-lead';
