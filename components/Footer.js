'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
const groups = [
  ['Shop & Support', [['About Skaarvi Shop', '/information/about-skaarvi-shop'], ['Contact Us', '/information/contact-us'], ['Help Centre', '/information/help-centre'], ['Track Your Order', '/customer/orders'], ['Frequently Asked Questions', '/information/faq'], ['Become a Seller', '/manufacturer/register'], ['Become a Reseller', '/register/reseller']]],
  ['Policies', [['Shipping & Delivery Policy', '/information/shipping-delivery-policy'], ['Return & Refund Policy', '/information/return-refund-policy'], ['Cancellation Policy', '/information/cancellation-policy'], ['Privacy Policy', '/information/privacy-policy'], ['Terms & Conditions', '/information/terms-conditions']]],
  ['Business & Trust', [['Seller Agreement', '/information/seller-agreement'], ['Reseller Agreement', '/information/reseller-agreement'], ['Grievance Officer Details', '/information/grievance-officer'], ['Registered Company Details', '/information/registered-company']]],
];
export default function Footer() {
  const [profile, setProfile] = useState({});
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/public/site/config', { signal: controller.signal }).then(async (response) => {
      if (!response.ok) throw new Error('Approved contact information is temporarily unavailable.');
      setProfile((await response.json()).data.profile);
    }).catch((err) => { if (err.name !== 'AbortError') setError(err.message); });
    return () => controller.abort();
  }, []);
  return <footer className="relative overflow-hidden bg-gradient-to-br from-[#1b0d32] via-[#281440] to-[#3c1b59] text-gray-300">
    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#5422A6] via-[#bf74bd] to-[#ff9148]" />
    <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full bg-purple-400/10 blur-3xl" />
    <div className="relative mx-auto max-w-7xl px-5 py-12">
    <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
      <section className="space-y-4"><div className="group flex items-center gap-3"><span className="rounded-xl bg-white/10 p-2 transition-colors group-hover:bg-white/20"><BrandLogo className="h-10 w-10 transition-transform duration-300 motion-safe:group-hover:rotate-3" /></span><h2 className="text-xl font-bold text-white">Skaarvi Shop</h2></div>
        <p className="text-sm">Shop Smart. Live Better.</p>
        {profile.legalName && <p className="break-words text-sm">{profile.legalName}</p>}
        {profile.address && <p className="break-words text-sm">{profile.address}</p>}
        {profile.email && <a className="block break-all text-sm hover:text-white focus-visible:outline-white" href={`mailto:${profile.email}`}>{profile.email}</a>}
        {profile.phone && <a className="block text-sm hover:text-white focus-visible:outline-white" href={`tel:${profile.phone.replace(/[^\d+]/g, '')}`}>{profile.phone}</a>}
        <div className="flex flex-wrap gap-2">{(profile.socialLinks || []).map((link) => <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="rounded-full border border-white/20 px-3 py-1.5 text-sm transition-colors hover:border-white/60 hover:bg-white/10 hover:text-white focus-visible:outline-white">{link.label}</a>)}</div>
        {error && <p role="status" className="text-sm">{error}</p>}
      </section>
      {groups.map(([title, links]) => <section key={title}><h3 className="mb-4 font-semibold text-white">{title}</h3><ul className="space-y-3">{links.map(([label, href]) => <li key={href}><Link className="group inline-flex items-center gap-1 text-sm transition-colors hover:text-white focus-visible:text-white focus-visible:outline-white motion-safe:hover:translate-x-1 motion-safe:focus-visible:translate-x-1" href={href}>{label}<ArrowUpRight aria-hidden="true" className="h-3.5 w-3.5 flex-none text-orange-300 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" /></Link></li>)}</ul></section>)}
    </div><p className="mt-8 border-t border-white/20 pt-6 text-center text-sm">&copy; {new Date().getFullYear()} Skaarvi Shop. All rights reserved.</p>
  </div></footer>;
}
