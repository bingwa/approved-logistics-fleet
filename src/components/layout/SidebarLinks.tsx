/* src/components/layout/SidebarLinks.tsx */

import { LayoutDashboard, Wrench, Fuel, Shield, FileText, User, Settings } from 'lucide-react'

export const sidebarLinks = [
  { name: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  // { name: 'Fleet', href: '/fleet', icon: Truck },          ← DELETE
  { name: 'Maintenance', href: '/maintenance', icon: Wrench },
  { name: 'Fuel', href: '/fuel', icon: Fuel },
  { name: 'Compliance', href: '/compliance', icon: Shield },
  { name: 'Reports', href: '/reports', icon: FileText },
  { name: 'Profile', href: '/profile', icon: User },
  { name: 'Settings', href: '/settings', icon: Settings }
]
