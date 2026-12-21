'use client';

import { useAdminAuth } from '@/lib/adminAuth';
import { useRouter, usePathname } from 'next/navigation';
import { useDispatch } from 'react-redux';
import { logout } from '@/store/slices/authSlice';
import { 
  LayoutDashboard, Users, Package, LogOut, Menu, X, Settings, 
  ShoppingCart, UserCheck, FolderOpen, DollarSign, BarChart3, Wallet, ArrowUpRight, Award, TrendingUp, Image, MessageCircle, LayoutGrid, Star
} from 'lucide-react';
import { useState, useTransition, useEffect } from 'react';
import toast from 'react-hot-toast';
import ThemeSwitcher from '@/components/ThemeSwitcher';
import MobileRoleNavigation from '@/components/navigation/MobileRoleNavigation';
import BrandLogo from '@/components/BrandLogo';
import api from '@/lib/api';

export default function AdminLayout({ children }) {
  const pathname = usePathname();
  return pathname === '/admin' ? <>{children}</> : <AdminPortalLayout>{children}</AdminPortalLayout>;
}

function AdminPortalLayout({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const dispatch = useDispatch();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [optimisticPath, setOptimisticPath] = useState(null);
  const [access, setAccess] = useState(null);
  const [accessError, setAccessError] = useState('');

  // For all other admin routes, apply full auth check
  const { user } = useAdminAuth();

  useEffect(() => {
    if (!user || !['admin', 'staff'].includes(user.role)) return;
    let current = true;
    api.get('/api/admin/access').then(({ data }) => {
      if (current) { setAccess(data.data); setAccessError(''); }
    }).catch((error) => {
      if (current) { setAccess(null); setAccessError(error.response?.data?.message || 'Unable to verify admin access'); }
    });
    return () => { current = false; };
  }, [user?.id, user?.role]);

  useEffect(() => {
    const desktopQuery = window.matchMedia('(min-width: 1024px)');
    const syncNavigationMode = () => setSidebarOpen(desktopQuery.matches);
    syncNavigationMode();
    desktopQuery.addEventListener('change', syncNavigationMode);
    return () => desktopQuery.removeEventListener('change', syncNavigationMode);
  }, []);

  // Prefetch all navigation routes on mount for instant navigation
  useEffect(() => {
    navigation.forEach((item) => {
      router.prefetch(item.href);
    });
  }, [router, access]);

  useEffect(() => {
    if (!access || access.superAdmin) return;
    if (!navigation.some((item) => pathname === item.href || pathname?.startsWith(`${item.href}/`)))
      router.replace('/admin/workspace');
  }, [pathname, access, router]);

  const handleLogout = async () => {
    try {
      // Call logout API to clear cookies
      const response = await fetch('/api/auth/logout', { method: 'POST', headers: {
        Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
      } });
      if (!response.ok) toast.error('Local sign-in cleared; server session revocation could not be confirmed.');
    } catch (error) {
      console.error('Logout error:', error);
      toast.error('Local sign-in cleared; server session revocation could not be confirmed.');
    }
    
    dispatch(logout());
    localStorage.removeItem('token');
    localStorage.removeItem('refreshToken');
    
    // Reset theme to light for public pages
    localStorage.removeItem('adminTheme');
    
    window.location.replace('/');
  };

  const handleNavigation = (href) => {
    // Skip if already on this page
    if (pathname === href) return;
    
    // Close sidebar on mobile after navigation
    if (window.innerWidth < 1024) {
      setSidebarOpen(false);
    }
    
    // Immediate visual feedback
    setOptimisticPath(href);
    
    // Use startTransition for smooth navigation
    startTransition(() => {
      router.push(href);
      // Clear optimistic state after a short delay
      setTimeout(() => setOptimisticPath(null), 300);
    });
  };

  const allNavigation = [
    { name: 'Workspace', href: '/admin/workspace', icon: LayoutDashboard },
    { name: 'Dashboard', href: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Customers', href: '/admin/customers', icon: Users },
    { name: 'Orders', href: '/admin/orders', icon: ShoppingCart },
    { name: 'Returns', href: '/admin/returns', icon: Package },
    { name: 'Replacements', href: '/admin/replacements', icon: Package },
    { name: 'Manufacturers', href: '/admin/manufacturers', icon: Users },
    { name: 'Seller Reviews / Marketplace Support', href: '/admin/seller', icon: UserCheck },
    { name: 'Support Tickets', href: '/admin/support', icon: MessageCircle },
    { name: 'Resellers', href: '/admin/resellers', icon: UserCheck },
    { name: 'Upgrade Requests', href: '/admin/reseller-upgrade-requests', icon: UserCheck },
    { name: 'Products', href: '/admin/products', icon: Package },
    { name: 'Inventory', href: '/admin/inventory', icon: Package },
    { name: 'Product Reviews', href: '/admin/product-reviews', icon: Star },
    { name: 'Categories', href: '/admin/categories', icon: FolderOpen },
    { name: 'Wallets', href: '/admin/wallets', icon: Wallet },
    { name: 'Withdrawals', href: '/admin/withdrawals', icon: ArrowUpRight },
    { name: 'Settlements', href: '/admin/settlements', icon: DollarSign },
    { name: 'Payments & Reconciliation', href: '/admin/payments', icon: DollarSign },
    { name: 'Referrals', href: '/admin/referrals', icon: Award },
    { name: 'Banners', href: '/admin/banners', icon: Image },
    { name: 'Coupons & Offers', href: '/admin/coupons', icon: Award },
    { name: 'Homepage', href: '/admin/homepage', icon: LayoutGrid },
    { name: 'Site Content & Legal', href: '/admin/site', icon: FolderOpen },
    { name: 'Shipping & Return Receipts', href: '/admin/shipping', icon: Package },
    { name: 'Demand Analytics', href: '/admin/demand-analytics', icon: TrendingUp },
    { name: 'Live Chat', href: '/admin/live-chat', icon: MessageCircle },
    { name: 'Reports', href: '/admin/reports', icon: BarChart3 },
    { name: 'Notifications', href: '/admin/notifications', icon: MessageCircle },
    { name: 'Staff Access', href: '/admin/staff', icon: Users },
    { name: 'Activity Logs', href: '/admin/activity', icon: BarChart3 },
    { name: 'Settings', href: '/admin/settings', icon: Settings },
  ];
  const permissionNames = { workspace: 'access', homepage: 'homepage-sections', seller: 'manufacturers', 'reseller-upgrade-requests': 'resellers' };
  const navigation = allNavigation.filter((item) => {
    const permission = permissionNames[item.href.split('/')[2]] || item.href.split('/')[2];
    return access?.superAdmin || permission === 'access' || access?.permissions.includes(permission);
  });
  const mobileNavigation = user?.role === 'staff' ? navigation.slice(0, 4) : [
    { name: 'Home', href: '/admin/dashboard', icon: LayoutDashboard },
    { name: 'Orders', href: '/admin/orders', icon: ShoppingCart },
    { name: 'Products', href: '/admin/products', icon: Package },
    { name: 'Users', href: '/admin/manufacturers', icon: Users },
  ];
  const currentPage = navigation.find((item) => (
    pathname === item.href || pathname?.startsWith(`${item.href}/`)
  ))?.name || 'Skaarvi Admin';

  if (!user) return null; // Wait for auth check
  if (accessError) return <div className="p-6"><p role="alert" className="text-red-600">{accessError}</p><button onClick={handleLogout} className="mt-4 rounded border p-3">Sign out</button></div>;
  if (!access) return <p className="p-6" role="status">Verifying admin access...</p>;
  if (!access.superAdmin && !navigation.some((item) => pathname === item.href || pathname?.startsWith(`${item.href}/`))) return null;

  return (
    <div className="portal-shell min-h-screen" style={{ backgroundColor: 'rgb(var(--color-surface))' }}>
      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 pt-[env(safe-area-inset-top)] shadow-xl transition-all duration-300 ease-in-out lg:pt-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        style={{ 
          backgroundColor: 'rgb(var(--color-background))',
          borderRight: '1px solid rgb(var(--color-border))'
        }}
      >
        <div className="flex flex-col h-full">
          {/* Logo */}
          <div className="flex items-center justify-between h-16 px-6" style={{ borderBottom: '1px solid rgb(var(--color-border))' }}>
            <div className="flex items-center gap-2">
              <BrandLogo className="h-8 w-8 flex-shrink-0" />
              <h1 className="text-xl font-bold" style={{ color: 'rgb(var(--color-primary))' }}>Skaarvi Admin</h1>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden hover:opacity-70 transition-opacity"
              style={{ color: 'rgb(var(--color-text-secondary))' }}
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto scrollbar-thin scrollbar-thumb-gray-300 dark:scrollbar-thumb-gray-700">
            {navigation.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href || pathname?.startsWith(item.href + '/');
              const isOptimistic = optimisticPath === item.href;
              const shouldHighlight = isActive || isOptimistic;
              
              return (
                <button
                  key={item.name}
                  onClick={() => handleNavigation(item.href)}
                  disabled={isOptimistic}
                  className="flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-100 ease-out transform hover:scale-[1.02] active:scale-[0.98] w-full disabled:cursor-wait"
                  style={shouldHighlight ? {
                    backgroundColor: 'rgb(var(--color-primary))',
                    color: 'white',
                    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
                    opacity: isOptimistic ? 0.9 : 1
                  } : {
                    color: 'rgb(var(--color-text))'
                  }}
                  onMouseEnter={(e) => {
                    if (!shouldHighlight) {
                      e.currentTarget.style.backgroundColor = 'rgba(var(--color-primary), 0.1)';
                      e.currentTarget.style.transform = 'translateX(4px) scale(1.02)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!shouldHighlight) {
                      e.currentTarget.style.backgroundColor = 'transparent';
                      e.currentTarget.style.transform = 'translateX(0) scale(1)';
                    }
                  }}
                >
                  <Icon className={`w-5 h-5 ${isOptimistic ? 'animate-pulse' : ''}`} />
                  <span className="font-medium">{item.name}</span>
                  {isOptimistic && (
                    <div className="ml-auto">
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>

          {/* User Info & Logout */}
          <div className="p-4" style={{ borderTop: '1px solid rgb(var(--color-border))' }}>
            <div className="flex items-center gap-3 px-4 py-3 mb-2 rounded-lg" style={{ backgroundColor: 'rgb(var(--color-surface))' }}>
              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-semibold" style={{ backgroundColor: 'rgb(var(--color-primary))' }}>
                {user.email?.[0]?.toUpperCase() || 'A'}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium truncate" style={{ color: 'rgb(var(--color-text))' }}>{user.email}</p>
                <p className="text-xs" style={{ color: 'rgb(var(--color-text-secondary))' }}>{access.role}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex items-center gap-3 w-full px-4 py-3 rounded-lg transition-all duration-200 ease-in-out hover:scale-[1.02]"
              style={{ color: 'rgb(var(--color-danger))' }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'rgba(var(--color-danger), 0.1)';
                e.currentTarget.style.transform = 'translateX(4px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.transform = 'translateX(0)';
              }}
            >
              <LogOut className="w-5 h-5" />
              <span className="font-medium">Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className={`transition-all duration-300 ease-in-out ${sidebarOpen ? 'lg:pl-64' : 'pl-0'}`}>
        {/* Header */}
        <header className="sticky top-0 z-40" style={{ 
          backgroundColor: 'rgb(var(--color-background))',
          borderBottom: '1px solid rgb(var(--color-border))'
        }}>
          <div className="flex min-h-16 items-center justify-between px-4 pt-[env(safe-area-inset-top)] lg:h-16 lg:px-6 lg:pt-0">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="flex h-11 w-11 items-center justify-center rounded-lg transition-opacity hover:opacity-70"
              style={{ color: 'rgb(var(--color-text-secondary))' }}
              aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            >
              <Menu className="w-6 h-6" />
            </button>
            <p className="min-w-0 flex-1 truncate px-3 text-base font-semibold lg:hidden" style={{ color: 'rgb(var(--color-text))' }}>
              {currentPage}
            </p>
            <div className="hidden sm:block">
              <ThemeSwitcher />
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-24 lg:pb-6">
          {isPending && (
            <div className="fixed top-16 left-0 right-0 z-50 h-1" style={{ backgroundColor: 'rgba(var(--color-primary), 0.1)' }}>
              <div 
                className="h-full animate-loading-bar" 
                style={{ backgroundColor: 'rgb(var(--color-primary))' }}
              />
            </div>
          )}
          <div className={`transition-opacity duration-200 ${isPending ? 'opacity-60 pointer-events-none' : 'opacity-100'}`}>
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-black bg-opacity-50 lg:hidden transition-opacity duration-300"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close navigation menu"
        />
      )}

      <MobileRoleNavigation
        items={mobileNavigation}
        pathname={pathname}
        moreOpen={sidebarOpen}
        onMoreToggle={() => setSidebarOpen((open) => !open)}
        onNavigate={() => setSidebarOpen(false)}
      />
    </div>
  );
}
