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
      <body>{children}</body>
    </html>
  );
}
