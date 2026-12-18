import type { Metadata } from 'next';
import './globals.css';
import './watch.css';
export const metadata: Metadata = { title: 'TWOGETHER — A little closer, wherever you are', description: 'A private cinema for two.' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en"><body>{children}</body></html>; }
