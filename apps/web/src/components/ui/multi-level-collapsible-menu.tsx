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

  if (isFolder) {
    return (
      <Collapsible
        className="group/collapsible"
        defaultOpen={defaultOpenIds?.has(item.id)}
      >
        <CollapsibleTrigger asChild>
          <Item
            className={cn(
              'group/item cursor-pointer py-1.5 text-slate-600 hover:bg-accent hover:text-foreground dark:text-slate-300 data-[state=open]:text-foreground',
              isSelected && 'bg-accent font-medium text-foreground',
            )}
            size="xs"
            style={{ paddingLeft: `${level * 12 + 8}px` }}
          >
            <ItemMedia variant="icon">
              <div className="size-3.5 text-muted-foreground group-hover/item:text-foreground">
                {item.icon}
              </div>
            </ItemMedia>
            <ItemTitle className="text-sm group-data-[state=open]/collapsible:font-semibold">
              {item.name}
            </ItemTitle>
            <ChevronRightIcon
              aria-hidden="true"
              className="ml-auto size-4 text-muted-foreground transition-transform duration-150 group-data-[state=open]/collapsible:rotate-90"
            />
          </Item>
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-hidden pt-0.5 data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down">
          <div className="flex flex-col gap-0.5">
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
      className={cn(
        'group/item cursor-pointer py-1.5 text-slate-600 hover:bg-accent hover:text-foreground dark:text-slate-300',
        'data-[active=true]:bg-indigo-50 data-[active=true]:font-medium data-[active=true]:text-indigo-700',
        'dark:data-[active=true]:bg-indigo-950/60 dark:data-[active=true]:text-indigo-300',
      )}
      data-active={isSelected}
      onClick={() => onSelect(item)}
      size="xs"
      style={{ paddingLeft: `${level * 12 + 8}px` }}
    >
      <ItemMedia variant="icon">
        <div className="size-3.5 text-muted-foreground group-hover/item:text-foreground group-data-[active=true]/item:text-indigo-600 dark:group-data-[active=true]/item:text-indigo-400">
          {item.icon}
        </div>
      </ItemMedia>
      <ItemTitle className="text-sm">{item.name}</ItemTitle>
      {item.badge !== undefined && (
        <span className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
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
        <div className="flex flex-col gap-0.5">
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
          <div className="flex flex-col gap-0.5">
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
