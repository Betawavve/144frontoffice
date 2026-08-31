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
  description: '2025년 11월 스토브리그에서 2026시즌을 준비하는 주간 단장 시뮬레이션',
  metadataBase: new URL('https://front-office-144.dudgur1227765916.chatgpt.site'),
  openGraph: {
    title: 'FRONT OFFICE 144',
    description: '2025년 11월 스토브리그에서 2026시즌을 준비하는 주간 단장 시뮬레이션',
    url: 'https://front-office-144.dudgur1227765916.chatgpt.site',
    images: [
      {
        url: 'https://front-office-144.dudgur1227765916.chatgpt.site/og.png',
        width: 1672,
        height: 941,
        alt: 'FRONT OFFICE 144',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'FRONT OFFICE 144',
    description: '2025년 11월 스토브리그에서 2026시즌을 준비하는 주간 단장 시뮬레이션',
    images: ['https://front-office-144.dudgur1227765916.chatgpt.site/og.png'],
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ko">
      <body className={`${bodyFont.variable} ${displayFont.variable}`}>{children}</body>
    </html>
  );
}
