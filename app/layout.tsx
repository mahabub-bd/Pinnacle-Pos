import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/auth-provider';
import { AppShell } from '@/components/app-shell';
import './globals.css';

export const metadata: Metadata = {
  title: 'Pinnacle POS — Point of Sale & Double-Entry Accounting',
  description: 'Retail Point of Sale with Perpetual Inventory, Cash Shifts, Credit/AR, Role-Based Access, and Pinnacle Mart Chart of Accounts.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          <AppShell>{children}</AppShell>
        </AuthProvider>
      </body>
    </html>
  );
}
