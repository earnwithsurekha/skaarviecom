export default function robots() {
  const origin = process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL;
  return { rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/admin/', '/customer/', '/manufacturer/', '/reseller/', '/checkout', '/cart', '/login/', '/register/'] },
    ...(origin && { sitemap: new URL('/sitemap.xml', origin).toString() }) };
}
