"use client";

import { type ReactNode, useState } from "react";
import { User } from "lucide-react";
import { cx } from "@/utils/cx";
import { Avatar, type AvatarProps } from "./Component";
import {
  AvatarBadgeSizeContext,
  AvatarOnlineIndicator,
  VerifiedTick,
  badgePositions,
} from "./base-components";

const labelGroupStyles = {
  sm: { title: "text-sm", subtitle: "text-xs" },
  md: { title: "text-sm", subtitle: "text-sm" },
  lg: { title: "text-md", subtitle: "text-md" },
};

export interface AvatarLabelGroupProps extends AvatarProps {
  size: "sm" | "md" | "lg";
  rounded?: boolean;
  title: string | ReactNode;
  subtitle: string | ReactNode;
  avatarClassName?: string;
}

export const AvatarLabelGroup = ({
  title,
  subtitle,
  className,
  rounded,
  avatarClassName,
  ...props
}: AvatarLabelGroupProps) => {
  return (
    <figure className={cx("group flex min-w-0 flex-1 items-center gap-2", className)}>
      <Avatar border rounded={rounded} className={avatarClassName} {...props} />
      <figcaption className="min-w-0 flex-1">
        <p className={cx("font-semibold text-primary", labelGroupStyles[props.size].title)}>
          {title}
        </p>
        <p className={cx("truncate text-tertiary", labelGroupStyles[props.size].subtitle)}>
          {subtitle}
        </p>
      </figcaption>
    </figure>
  );
};

const profilePhotoStyles = {
  sm: {
    root: "size-18 p-0.75",
    rootWithPlaceholder: "p-1",
    content: "outline-[0.5px] -outline-offset-[0.5px] before:border",
    icon: "size-9",
    initials: "text-display-sm font-semibold",
  },
  md: {
    root: "size-24 p-1",
    rootWithPlaceholder: "p-1.25",
    content: "shadow-xl outline-[0.75px] -outline-offset-[0.75px] before:border-[1.5px]",
    icon: "size-12",
    initials: "text-display-md font-semibold",
  },
  lg: {
    root: "size-40 p-1.5",
    rootWithPlaceholder: "p-1.75",
    content: "shadow-2xl outline-[0.75px] -outline-offset-[0.75px] before:border-[1.5px]",
    icon: "size-20",
    initials: "text-display-xl font-semibold",
  },
};

const badgeSizeMap = {
  sm: "2xl",
  md: "3xl",
  lg: "4xl",
} as const;

export interface AvatarProfilePhotoProps extends AvatarProps {
  size: "sm" | "md" | "lg";
}

export const AvatarProfilePhoto = ({
  size = "md",
  src,
  alt,
  initials,
  placeholder,
  placeholderIcon: PlaceholderIcon,
  verified,
  badge,
  status,
  className,
}: AvatarProfilePhotoProps) => {
  const [isFailed, setIsFailed] = useState(false);

  const renderMainContent = () => {
    if (src && !isFailed) {
      return (
        <div
          className={cx(
            "relative size-full overflow-hidden rounded-full outline-black/16 before:absolute before:inset-0 before:rounded-full before:border-white/32 before:mask-[linear-gradient(to_bottom,black_0%,transparent_25%,transparent_75%,black_100%)]",
            profilePhotoStyles[size].content
          )}
        >
          <img
            src={src}
            alt={alt}
            onError={() => setIsFailed(true)}
            className="size-full object-cover"
          />
        </div>
      );
    }

    if (initials) {
      return (
        <div
          className={cx(
            "flex size-full items-center justify-center rounded-full bg-tertiary ring-1 ring-secondary_alt outline-transparent before:hidden",
            profilePhotoStyles[size].content
          )}
        >
          <span className={cx("text-quaternary", profilePhotoStyles[size].initials)}>
            {initials}
          </span>
        </div>
      );
    }

    if (PlaceholderIcon) {
      return (
        <div
          className={cx(
            "flex size-full items-center justify-center rounded-full bg-tertiary ring-1 ring-secondary_alt outline-transparent before:hidden",
            profilePhotoStyles[size].content
          )}
        >
          <PlaceholderIcon className={cx("text-fg-quaternary", profilePhotoStyles[size].icon)} />
        </div>
      );
    }

    return (
      <div
        className={cx(
          "flex size-full items-center justify-center rounded-full bg-tertiary ring-1 ring-secondary_alt outline-transparent before:hidden",
          profilePhotoStyles[size].content
        )}
      >
        {placeholder || <User className={cx("text-fg-quaternary", profilePhotoStyles[size].icon)} />}
      </div>
    );
  };

  const renderBadgeContent = () => {
    if (status) {
      return (
        <AvatarOnlineIndicator
          status={status}
          className={badgePositions.profilePhoto[size]}
        />
      );
    }

    if (verified) {
      return (
        <VerifiedTick className={cx("absolute", badgePositions.profilePhoto[size])} />
      );
    }

    return badge;
  };

  return (
    <div
      className={cx(
        "relative flex shrink-0 items-center justify-center rounded-full bg-primary ring-1 ring-secondary_alt",
        profilePhotoStyles[size].root,
        (!src || isFailed) && profilePhotoStyles[size].rootWithPlaceholder,
        className
      )}
    >
      {renderMainContent()}
      <AvatarBadgeSizeContext.Provider value={badgeSizeMap[size]}>
        {renderBadgeContent()}
      </AvatarBadgeSizeContext.Provider>
    </div>
  );
};
