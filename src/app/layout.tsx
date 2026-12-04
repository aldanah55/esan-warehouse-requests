import "./globals.css";
export const metadata = { title: "Warehouse Requests", description: "نظام طلبات شراء المستودع" };
export default function RootLayout({ children }: Readonly<{children: React.ReactNode}>) {
  return <html lang="ar" dir="rtl"><body>{children}</body></html>;
}
