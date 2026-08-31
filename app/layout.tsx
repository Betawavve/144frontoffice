import type { Metadata } from 'next';
import { Noto_Sans_KR, Oswald } from 'next/font/google';
import './globals.css';

const bodyFont = Noto_Sans_KR({
  variable: '--font-body',
  subsets: ['latin'],
});

const displayFont = Oswald({
  variable: '--font-display',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'FRONT OFFICE 144',
  description: '실제 2026 KBO에서 시작하는 주간 단장 시뮬레이션',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className={`${bodyFont.variable} ${displayFont.variable}`}>{children}</body>
    </html>
  );
}
