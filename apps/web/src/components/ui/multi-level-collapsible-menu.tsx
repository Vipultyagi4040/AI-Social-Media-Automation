import {
  BellIcon,
  ChartBarIcon,
  ChevronRightIcon,
  CreditCardIcon,
  FileTextIcon,
  LayoutDashboardIcon,
  MessageSquareIcon,
  SettingsIcon,
  ShieldIcon,
  UserIcon,
} from 'lucide-react';
import { type ReactElement, useState } from 'react';
import {
  Card,
  CardContent,
} from '@/components/ui/multi-level-collapsible-menu-utils/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/multi-level-collapsible-menu-utils/collapsible';
import {
  Item,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/multi-level-collapsible-menu-utils/item';
import { cn } from '@/lib/utils';

export type NavItem = {
  id: string;
  name: string;
  icon: ReactElement;
  to?: string;
  badge?: string | number;
  items?: NavItem[];
};

const defaultNavItems: NavItem[] = [
  {
    icon: <LayoutDashboardIcon />,
    id: 'dashboard',
    items: [
      {
        icon: <ChartBarIcon />,
        id: 'analytics',
        items: [
          {
            icon: <FileTextIcon aria-hidden="true" />,
            id: 'real-time',
            name: 'Real-time',
          },
          {
            icon: <FileTextIcon aria-hidden="true" />,
            id: 'historical',
            name: 'Historical',
          },
        ],
        name: 'Analytics',
      },
      {
        icon: <MessageSquareIcon aria-hidden="true" />,
        id: 'reports',
        name: 'Reports',
      },
    ],
    name: 'Dashboard',
  },
  {
    icon: <UserIcon aria-hidden="true" />,
    id: 'team',
    items: [
      { icon: <UserIcon aria-hidden="true" />, id: 'members', name: 'Members' },
      { icon: <ShieldIcon aria-hidden="true" />, id: 'permissions', name: 'Permissions' },
    ],
    name: 'Team',
  },
  {
    icon: <CreditCardIcon aria-hidden="true" />,
    id: 'billing',
    name: 'Billing',
  },
  {
    icon: <SettingsIcon aria-hidden="true" />,
    id: 'settings',
    name: 'Settings',
  },
  {
    icon: <BellIcon aria-hidden="true" />,
    id: 'notifications',
    name: 'Notifications',
  },
];

function NavMenuItem({
  item,
  level = 0,
  selectedId,
  defaultOpenIds,
  onSelect,
}: {
  item: NavItem;
  level?: number;
  selectedId: string | null;
  defaultOpenIds?: Set<string>;
  onSelect: (item: NavItem) => void;
}) {
  const isFolder = Boolean(item.items && item.items.length > 0);
  const isSelected = selectedId === item.id;
  const isTopLevelGroup = level === 0 && isFolder;
  const paddingLeft = `${level * 14 + 14}px`;

  if (isFolder) {
    return (
      <Collapsible
        className="group/collapsible"
        defaultOpen={defaultOpenIds?.has(item.id)}
      >
        <CollapsibleTrigger asChild>
          <Item
            className={cn(
              isTopLevelGroup
                ? 'neu-group-trigger cursor-pointer'
                : 'neu-item cursor-pointer font-medium',
            )}
            size="xs"
            style={{ paddingLeft }}
          >
            <ItemMedia variant="icon">
              <div
                className="size-4"
                style={{ color: isTopLevelGroup ? 'var(--neu-text)' : 'currentColor' }}
              >
                {item.icon}
              </div>
            </ItemMedia>
            <ItemTitle
              className={cn(
                'text-sm',
                isTopLevelGroup ? 'font-bold' : 'group-data-[state=open]/collapsible:font-semibold',
              )}
            >
              {item.name}
            </ItemTitle>
            <ChevronRightIcon
              aria-hidden="true"
              className="ml-auto size-4 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90"
              style={{ color: 'var(--neu-muted)' }}
            />
          </Item>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden pt-1 data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-col gap-1">
            {item.items?.map((child) => (
              <NavMenuItem
                key={child.id}
                item={child}
                level={level + 1}
                selectedId={selectedId}
                defaultOpenIds={defaultOpenIds}
                onSelect={onSelect}
              />
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>
    );
  }

  return (
    <Item
      className="neu-item group/item cursor-pointer"
      data-active={isSelected}
      onClick={() => onSelect(item)}
      size="xs"
      style={{ paddingLeft }}
    >
      <ItemMedia variant="icon">
        <div
          className="size-4"
          style={{ color: isSelected ? 'var(--neu-accent)' : 'currentColor' }}
        >
          {item.icon}
        </div>
      </ItemMedia>
      <ItemTitle className={cn('text-sm', isSelected && 'font-semibold')}>
        {item.name}
      </ItemTitle>
      {item.badge !== undefined && (
        <span
          className="neu-pressed ml-auto rounded-full px-2 py-0.5 text-xs font-medium"
          style={{ color: 'var(--neu-text)', fontSize: '12px' }}
        >
          {item.badge}
        </span>
      )}
    </Item>
  );
}

export function MultiLevelCollapsibleMenu({
  items,
  selectedId,
  defaultOpenIds,
  onSelect,
  className,
}: {
  items: NavItem[];
  selectedId: string | null;
  defaultOpenIds?: Set<string>;
  onSelect: (item: NavItem) => void;
  className?: string;
}) {
  return (
    <Card className={cn('border-0 bg-transparent p-0 shadow-none', className)}>
      <CardContent className="p-0">
        <div className="flex flex-col gap-1.5">
          {items.map((item) => (
            <NavMenuItem
              key={item.id}
              item={item}
              selectedId={selectedId}
              defaultOpenIds={defaultOpenIds}
              onSelect={onSelect}
            />
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

export function Pattern() {
  const [selectedId, setSelectedId] = useState<string | null>('real-time');

  return (
    <div className="min-h-64 w-full max-w-56">
      <Card className="p-0">
        <CardContent className="p-1">
          <div className="flex flex-col gap-1">
            {defaultNavItems.map((item) => (
              <NavMenuItem
                key={item.id}
                item={item}
                selectedId={selectedId}
                onSelect={(selected) => setSelectedId(selected.id)}
              />
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default Pattern;
