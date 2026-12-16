import type { Metadata, Viewport } from 'next';
import { Analytics } from "@vercel/analytics/next"

import './globals.css';

export const metadata: Metadata = {
  title: '유영 — 지구의 바다를 헤엄쳐서.',
  description: '실제 지구 바다 지도 위를 3D로 헤엄치며 다른 사람들과 실시간으로 만나는 웹',
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#010B14',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          as="style"
          crossOrigin="anonymous"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css"
        />
      </head>
      <body className="bg-abyss text-foam">
        <Analytics />
        {children}
      </body>
    </html>
  );
}
