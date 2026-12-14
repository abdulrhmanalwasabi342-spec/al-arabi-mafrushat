import './globals.css';
export const metadata = {
  title: 'العربي للمفروشات — فخامة وجودة بأسعار جملة الجملة',
  description: 'العربي للمفروشات في صنعاء: مجالس عربية وقطنية ومغربي ووجهين، كنب، انتريهات، ستائر. شارع 16، القبة الخضراء.',
  icons: { icon: '/logo.jpg' },
};
export const viewport = { width: 'device-width', initialScale: 1 };
export default function RootLayout({ children }) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@600;700;800&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
