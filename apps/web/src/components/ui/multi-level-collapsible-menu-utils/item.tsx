import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const itemVariants = cva(
  'flex w-full items-center gap-2.5 text-left text-sm outline-none',
  {
    variants: {
      size: {
        default: 'px-3.5 py-2.5 text-sm',
        sm: 'px-3 py-2 text-sm',
        xs: 'text-[13px]',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  },
);

export interface ItemProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof itemVariants> {}

const Item = React.forwardRef<HTMLButtonElement, ItemProps>(
  ({ className, size, type = 'button', ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(itemVariants({ size }), className)}
      {...props}
    />
  ),
);
Item.displayName = 'Item';

export interface ItemMediaProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'icon';
}

const ItemMedia = React.forwardRef<HTMLDivElement, ItemMediaProps>(
  ({ className, variant = 'default', ...props }, ref) => (
    <div
      ref={ref}
      className={cn(
        'flex shrink-0 items-center justify-center',
        variant === 'icon' && '[&_svg]:h-4 [&_svg]:w-4',
        className,
      )}
      {...props}
    />
  ),
);
ItemMedia.displayName = 'ItemMedia';

const ItemTitle = React.forwardRef<HTMLSpanElement, React.HTMLAttributes<HTMLSpanElement>>(
  ({ className, ...props }, ref) => (
    <span ref={ref} className={cn('truncate', className)} {...props} />
  ),
);
ItemTitle.displayName = 'ItemTitle';

export { Item, ItemMedia, ItemTitle, itemVariants };
