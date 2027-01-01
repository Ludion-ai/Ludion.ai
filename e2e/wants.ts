// 欲しい物を送る、読む、取り消す道具。live のサーバーに向ける。

import { expect } from '@playwright/test';
import { randomBytes, randomInt } from 'node:crypto';
import { PEOPLE } from '../scripts/people.mjs';
import { loginAs } from './people';
export { d1, quote } from './db';
import { Visitor, ownOrigin } from './visitor';

export const mark = (label: string) => `${label}-${randomBytes(6).toString('hex')}`;
export const uniqueIp = () => `${randomInt(1, 224)}.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`;
export const today = () => new Date().toISOString().slice(0, 10);

export async function visitorOf(person: keyof typeof PEOPLE) {
  const visitor = new Visitor();
  expect((await loginAs(visitor, PEOPLE[person].login)).status).toBe(302);
  return visitor;
}

/** 欲しい物を送る。IP は毎回変える（回数の制限に当たらないように）。 */
export const send = (visitor: Visitor, body: unknown) => visitor.fetch('/api/want', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ownOrigin(), 'CF-Connecting-IP': uniqueIp() }, body: JSON.stringify(body) });
export const ownWants = async (visitor: Visitor) => ((await (await visitor.fetch('/api/account/wants')).json()) as { wants: { id: string; want: string; status: string }[] }).wants;
export const cancel = (visitor: Visitor, id: string) => visitor.fetch(`/api/account/wants/${id}`, { method: 'DELETE', headers: { Origin: ownOrigin() } });

/** その人の頼んだ物を、全部取り消す（テストの前と後の片付け）。 */
export async function clear(visitor: Visitor) {
  for (const { id } of await ownWants(visitor)) expect((await cancel(visitor, id)).status).toBe(204);
}

/** 会員が1つ頼み、その番号を返す。 */
export async function ask(visitor: Visitor, body: { want: string } & Record<string, unknown>) {
  expect((await send(visitor, body)).status).toBe(201);
  return (await ownWants(visitor)).find((item) => item.want === body.want)!.id;
}

/** 自分の1件を読む口。 */
export async function detail(visitor: Visitor, id: string) {
  const response = await visitor.fetch(`/api/account/wants/${id}`);
  return { response, want: response.status === 200 ? ((await response.json()) as { want: Record<string, unknown> }).want : null };
}

/** 運営の返事を置く口。 */
export const reply = (visitor: Visitor, id: string, text: unknown, origin: string | null = ownOrigin()) => visitor.post(`/api/review/wants/${id}/reply`, { reply: text }, origin);
