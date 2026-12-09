import { Inter } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/ThemeProvider';
import { ToastProvider } from '@/components/ui/primitives';
import { AppChrome } from '@/components/AppChrome';
const inter = Inter({
    subsets: ['latin'],
    variable: '--font-inter',
    display: 'swap',
});

export const metadata = {
    title: 'FindIt AI — The Lost & Found Detective',
    description: 'Lost items. Found connections. Multimodal AI matching, private ownership verification, and safe handover coordination.',
};
export default function RootLayout({ children }) {
    return (<html lang="en" suppressHydrationWarning className={inter.variable}>
      <body className="font-sans">
        <ThemeProvider>
          <ToastProvider>
            <AppChrome>{children}</AppChrome>
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>);
}
