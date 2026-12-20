'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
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
  return <footer className="bg-[#24143e] text-gray-300"><div className="mx-auto max-w-7xl px-5 py-12">
    <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
      <section className="space-y-4"><div className="flex items-center gap-3"><BrandLogo className="h-10 w-10" /><h2 className="text-xl font-bold text-white">Skaarvi Shop</h2></div>
        <p className="text-sm">Shop Smart. Live Better.</p>
        {profile.legalName && <p className="break-words text-sm">{profile.legalName}</p>}
        {profile.address && <p className="break-words text-sm">{profile.address}</p>}
        {profile.email && <a className="block break-all text-sm" href={`mailto:${profile.email}`}>{profile.email}</a>}
        {profile.phone && <a className="block text-sm" href={`tel:${profile.phone.replace(/[^\d+]/g, '')}`}>{profile.phone}</a>}
        <div className="flex flex-wrap gap-3">{(profile.socialLinks || []).map((link) => <a key={link.label} href={link.url} target="_blank" rel="noopener noreferrer" className="text-sm underline">{link.label}</a>)}</div>
        {error && <p role="status" className="text-sm">{error}</p>}
      </section>
      {groups.map(([title, links]) => <section key={title}><h3 className="mb-4 font-semibold text-white">{title}</h3><ul className="space-y-3">{links.map(([label, href]) => <li key={href}><Link className="text-sm hover:text-white focus:underline" href={href}>{label}</Link></li>)}</ul></section>)}
    </div><p className="mt-8 border-t border-white/20 pt-6 text-center text-sm">&copy; {new Date().getFullYear()} Skaarvi Shop. All rights reserved.</p>
  </div></footer>;
}
