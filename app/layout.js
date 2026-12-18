import './globals.css';

export const metadata = {
  title: '우리아이 식습관 성장기록',
  description: '식판 사진으로 아이별 식습관 변화 보고서를 만들어요',
};

export const viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="ko">
      <body>{children}</body>
    </html>
  );
}
