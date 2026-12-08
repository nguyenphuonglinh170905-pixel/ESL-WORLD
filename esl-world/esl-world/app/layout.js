import './globals.css';

export const metadata = {
  title: 'ESL World',
  description: 'Learn English, finish homework, build your own pixel world.',
};

export const viewport = { width: 'device-width', initialScale: 1, themeColor: '#1b2a4a' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link href="https://fonts.googleapis.com/css2?family=Pixelify+Sans:wght@500;700&family=Nunito:wght@400;600;700;800&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
