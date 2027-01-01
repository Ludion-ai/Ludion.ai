export const fakeGitHubId: (login: string) => number;
export const PEOPLE: Record<'member' | 'leaver' | 'pageLeaver' | 'operator', { login: string; handle: string; operator: boolean }>;
export const peopleSql: () => string;
