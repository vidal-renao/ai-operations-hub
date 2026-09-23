import {
  LayoutDashboard, Settings, Users, Shield, Store,
  Ticket, Server,
  CircleUser, Building2, Tag,
  Bed, KeyRound, WandSparkles,
  Scale, FileText,
  FolderOpen,
  Wallet, Receipt,
  BookOpen,
  Bot, Sparkles, Zap,
  ChartBar,
  Kanban, SquareCheck,
  Package, ShoppingCart,
  CalendarDays,
  Truck, MapPin, Search, Key, Plug,
  type LucideIcon,
} from 'lucide-react';

const ICONS: Record<string, LucideIcon> = {
  'layout-dashboard': LayoutDashboard,
  settings:           Settings,
  users:              Users,
  shield:             Shield,
  store:              Store,
  ticket:             Ticket,
  server:             Server,
  'user-circle':      CircleUser,
  'building-2':       Building2,
  tag:                Tag,
  bed:                Bed,
  'key-round':        KeyRound,
  'wand-2':           WandSparkles,
  scale:              Scale,
  'file-text':        FileText,
  'folder-open':      FolderOpen,
  wallet:             Wallet,
  receipt:            Receipt,
  'book-open':        BookOpen,
  bot:                Bot,
  sparkles:           Sparkles,
  zap:                Zap,
  'bar-chart-2':      ChartBar,
  kanban:             Kanban,
  'check-square':     SquareCheck,
  package:            Package,
  'shopping-cart':    ShoppingCart,
  'calendar-days':    CalendarDays,
  truck:              Truck,
  'map-pin':          MapPin,
  search:             Search,
  key:                Key,
  plug:               Plug,
};

interface NavIconProps {
  name: string;
  className?: string;
}

export function NavIcon({ name, className }: NavIconProps) {
  const Icon = ICONS[name] ?? LayoutDashboard;
  return <Icon className={className} />;
}
