import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DUSKWARD — Социальный сурвайвал-хоррор для 4–30 игроков',
  description:
    '2D пиксель-арт мультиплеерная игра в зацикленном лесном городке: 30 профессий «Бункера», 32 предмета, Талисманы, Радиовышка SOS и ночные Сущности.',
  icons: {
    icon: '/assets/favicon.png',
    apple: '/assets/apple-touch-icon.png',
  },
  openGraph: {
    title: 'DUSKWARD — Full Town Edition (4–30 игроков)',
    description: 'Выживайте днём, голосуйте на Совете «Бункера» и держите Талисманы ночью.',
    images: [{ url: '/assets/og-cover.jpg', width: 1200, height: 630, alt: 'DUSKWARD' }],
    type: 'website',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#0b0c10',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru" className="dark">
      <body className="min-h-screen overflow-x-hidden bg-[#0b0c10] text-[#e7dec8] antialiased selection:bg-amber-600/40 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
