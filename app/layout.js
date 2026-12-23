import './globals.css'
import './workspace.css'
export const metadata = {
  title: 'Style Weaver — Fashion intelligence',
  description: 'Explore measured fashion trends and model predictions.',
}
export default function RootLayout({ children }) {
  return (
    // Browser extensions can add attributes to both elements before React hydrates.
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  )
}
