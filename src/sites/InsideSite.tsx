// 中の画面（inside）の道。ブラウザは、この形のページでだけ読む（main.tsx）
import { useState } from 'react';
import { Navigate, Route, Routes, useLocation, type Location } from 'react-router';
import { PageShell } from '../components/room/PageShell';
import { RoomShell } from '../components/room/Shell';
import { isYou, YouSheet } from '../components/room/YouSheet';
import { MeProvider } from '../hooks/useMe';
import { AccountDeletePage } from '../pages/AccountPage';
import { AboutPage, PrivacyPage, TermsPage } from '../pages/InfoPages';
import { LoginPage, SignupPage } from '../pages/LoginPage';
import { FindView } from '../pages/room/FindView';
import { HomeView } from '../pages/room/HomeView';
import { MineView } from '../pages/room/MineView';
import { PlaceView } from '../pages/room/PlaceView';
import { OpsPage, ProductsAdminPage, UnlessNotFound, WantsPage } from './later';

/**
 * 中の画面の道。Worker が通す画面（worker/siteMode.ts の PAGES と INSIDE_PAGES）と同じ。
 * - RoomShell：1つの台に、1つの物。作る、わたしの物、見つける、物の部屋。ページを読み直さずに行き来する
 * - PageShell：ふつうのページ。ログイン、退会、運営、サイトの情報
 * - YouSheet：自分の紙（/account）。下の画面を替えずに、上に出す
 */
export function InsideSite() {
  const location = useLocation();
  const [under, setUnder] = useState(() => underOf(location));
  if (!isYou(location.pathname) && under !== location) setUnder(location);
  return (
    <MeProvider>
      <Screens location={under} />
      <YouSheet under={under} />
    </MeProvider>
  );
}

/** 紙の下の画面。じかに紙へ来た時は、はじめの画面 */
const underOf = (location: Location): Location => (isYou(location.pathname) ? { ...location, pathname: '/home', search: '', hash: '' } : location);

function Screens({ location }: { location: Location }) {
  return (
    <Routes location={location}>
      <Route element={<RoomShell />}>
        <Route index element={<HomeView />} />
        <Route path="home" element={<HomeView />} />
        <Route path="requests" element={<MineView />} />
        <Route path="made" element={<FindView />} />
        <Route path="requests/:id" element={<PlaceView />} />
        <Route path="made/:slug" element={<PlaceView />} />
        <Route path="products/:id" element={<PlaceView />} />
      </Route>
      <Route element={<PageShell />}>
        <Route path="login" element={<LoginPage />} />
        {/* 新しい登録（名前を決める画面）。Worker は live のときだけ通す（worker/siteMode.ts） */}
        <Route path="signup" element={<SignupPage />} />
        <Route path="account/delete" element={<AccountDeletePage />} />
        <Route path="admin" element={<UnlessNotFound><OpsPage /></UnlessNotFound>} />
        <Route path="admin/wants" element={<UnlessNotFound><WantsPage /></UnlessNotFound>} />
        <Route path="admin/products" element={<UnlessNotFound><ProductsAdminPage /></UnlessNotFound>} />
        <Route path="privacy" element={<PrivacyPage />} />
        <Route path="about" element={<AboutPage />} />
        <Route path="terms" element={<TermsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
