export const metadata = {
  title: 'Docker Lab - Next.js',
};

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
