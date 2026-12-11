import React, { useId } from 'react';
import type { ModuleId } from '../../types/workbench.ts';

export type XuanshuIconTone = 'muted' | 'accent' | 'subtle';

export interface XuanshuIconProps {
  className?: string;
  tone?: XuanshuIconTone;
}

/**
 * 玄枢 · 天枢精工双色定制矢量图标体系 (SSOT)
 * - 统一 24×24 光学网格、1.55px 建筑级描边与微透雕塑实面
 * - 所有 SVG 渐变均通过 React useId() 生成实例级唯一 ID，杜绝多实例渲染串色
 * - 静息态（muted）呈现沉静冷银灰；激活态（accent）点亮双色宝石高光；子导航（subtle）轻盈克制
 */

/** 快速启动：星枢跃迁（四芒星仪棱核 + 精密星轨弧 + 跃迁星点，与「天枢星仪」Logo 同源） */
export const XuanshuLauncherIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[18px] h-[18px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';
  const isSubtle = tone === 'subtle';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSubtle ? '#88c5fb' : '#9ed4ff'} />
            <stop offset="55%" stopColor={isSubtle ? '#57a4ec' : '#58aef9'} />
            <stop offset="100%" stopColor={isSubtle ? '#3c80cc' : '#3585dc'} />
          </linearGradient>
          <linearGradient id={fillGrad} x1="6" y1="4" x2="18" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7cc4ff" stopOpacity={isSubtle ? 0.24 : 0.36} />
            <stop offset="100%" stopColor="#2f7fd4" stopOpacity={isSubtle ? 0.08 : 0.14} />
          </linearGradient>
        </defs>
      )}
      {/* 外圈开口星轨弧 */}
      <path
        d="M19.8 12.6A7.8 7.8 0 1 1 11.4 4.2"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity={isMuted ? 0.52 : isSubtle ? 0.62 : 0.78}
      />
      {/* 中心四芒星枢棱核（雕塑实面 + 高光棱线） */}
      <path
        d="M12 5.4L13.75 10.25L18.6 12L13.75 13.75L12 18.6L10.25 13.75L5.4 12L10.25 10.25L12 5.4Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.16 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* 右上跃迁导向星点 */}
      <circle
        cx="17.8"
        cy="6.2"
        r="1.65"
        fill={isMuted ? 'currentColor' : '#8ed0ff'}
        fillOpacity={isMuted ? 0.72 : isSubtle ? 0.85 : 1}
      />
    </svg>
  );
};

/** 待办清单：超椭圆精工核验徽印（连续曲率超椭圆面 + 刀锋勾选） */
export const XuanshuTasksIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[18px] h-[18px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';
  const isSubtle = tone === 'subtle';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSubtle ? '#7fdcb0' : '#96ebc1'} />
            <stop offset="55%" stopColor={isSubtle ? '#4fc38c' : '#52cc92'} />
            <stop offset="100%" stopColor={isSubtle ? '#339867' : '#2ea069'} />
          </linearGradient>
          <linearGradient id={fillGrad} x1="5" y1="4" x2="19" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#74e0ab" stopOpacity={isSubtle ? 0.22 : 0.32} />
            <stop offset="100%" stopColor="#2c9764" stopOpacity={isSubtle ? 0.06 : 0.12} />
          </linearGradient>
        </defs>
      )}
      {/* 超椭圆雕塑底面 */}
      <path
        d="M12 3.4C17.4 3.4 20.6 5.1 20.6 12C20.6 18.9 17.4 20.6 12 20.6C6.6 20.6 3.4 18.9 3.4 12C3.4 5.1 6.6 3.4 12 3.4Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.13 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeOpacity={isMuted ? 0.72 : 0.92}
      />
      {/* 内部精工高光勾选 */}
      <path
        d="M8.4 12.25L10.85 14.7L15.85 9.45"
        stroke={isMuted ? 'currentColor' : isSubtle ? '#8ce4b8' : '#b7f6d7'}
        strokeWidth="1.85"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** 思维导图：星轨枢轴拓扑（中心光核 + 三向流畅贝塞尔分支 + 卫星节点） */
export const XuanshuMindMapIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[18px] h-[18px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';
  const isSubtle = tone === 'subtle';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSubtle ? '#c3b6ff' : '#d5cbff'} />
            <stop offset="55%" stopColor={isSubtle ? '#9b88f6' : '#a390fb'} />
            <stop offset="100%" stopColor={isSubtle ? '#735ed6' : '#7862de'} />
          </linearGradient>
          <linearGradient id={fillGrad} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#c4b8ff" stopOpacity={isSubtle ? 0.28 : 0.42} />
            <stop offset="100%" stopColor="#725cd9" stopOpacity={isSubtle ? 0.1 : 0.16} />
          </linearGradient>
        </defs>
      )}
      {/* 三向贝塞尔拓扑连线 */}
      <path
        d="M8.6 12C11.4 12 11.4 6.5 15.6 6.5M8.8 12H16M8.6 12C11.4 12 11.4 17.5 15.6 17.5"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={isMuted ? 0.6 : 0.85}
      />
      {/* 左侧主枢轴光核 */}
      <circle
        cx="6.1"
        cy="12"
        r="2.65"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.24 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.55"
      />
      {/* 右侧三枚平衡卫星节点 */}
      <circle
        cx="17.8"
        cy="6.5"
        r="2.05"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.16 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.45"
      />
      <circle
        cx="18.3"
        cy="12"
        r="1.95"
        fill={isMuted ? 'currentColor' : '#d8d0ff'}
        fillOpacity={isMuted ? 0.35 : isSubtle ? 0.72 : 0.92}
      />
      <circle
        cx="17.8"
        cy="17.5"
        r="2.05"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.16 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.45"
      />
    </svg>
  );
};

/** 文档表格：精工双层册页（叠层书脊感 + 微雕折角 + 结构行纹） */
export const XuanshuDocsIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[18px] h-[18px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';
  const isSubtle = tone === 'subtle';

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="5" y1="3" x2="19" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSubtle ? '#f7c582' : '#fbd49c'} />
            <stop offset="55%" stopColor={isSubtle ? '#e89d43' : '#f1a446'} />
            <stop offset="100%" stopColor={isSubtle ? '#c57722' : '#cc7b20'} />
          </linearGradient>
          <linearGradient id={fillGrad} x1="5" y1="3" x2="19" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f7c177" stopOpacity={isSubtle ? 0.24 : 0.34} />
            <stop offset="100%" stopColor="#c9791e" stopOpacity={isSubtle ? 0.06 : 0.12} />
          </linearGradient>
        </defs>
      )}
      {/* 精工主体册页 */}
      <path
        d="M5.5 6.2C5.5 4.85 6.55 3.8 7.9 3.8H13.7L18.5 8.6V17.8C18.5 19.15 17.45 20.2 16.1 20.2H7.9C6.55 20.2 5.5 19.15 5.5 17.8V6.2Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeOpacity={isMuted ? 0.78 : 0.94}
      />
      {/* 精工折角切面 */}
      <path
        d="M13.5 3.8V7.2C13.5 7.97 14.13 8.6 14.9 8.6H18.5"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity={isMuted ? 0.65 : 0.85}
      />
      {/* 内部排版与表头微结构 */}
      <rect
        x="8.5"
        y="8.1"
        width="3.2"
        height="1.7"
        rx="0.85"
        fill={isMuted ? 'currentColor' : '#fde0b4'}
        fillOpacity={isMuted ? 0.55 : isSubtle ? 0.75 : 0.95}
      />
      <path
        d="M8.6 12.6H15.4M8.6 15.8H13.1"
        stroke={isMuted ? 'currentColor' : isSubtle ? '#f7c582' : '#fde0b4'}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeOpacity={isMuted ? 0.68 : 0.9}
      />
    </svg>
  );
};

/** 灵感便签：精工折角卡笺 */
export const XuanshuMemoIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[17px] h-[17px]',
  tone = 'subtle',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fbd39b" />
            <stop offset="100%" stopColor="#d9872b" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f6bd71" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#c5741d" stopOpacity="0.08" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M6.2 4H17.8C19 4 20 5 20 6.2V14.2L14.6 19.6H6.2C5 19.6 4 18.6 4 17.4V6.2C4 5 5 4 6.2 4Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M14.4 19.6V15.4C14.4 14.74 14.94 14.2 15.6 14.2H20"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8.2 9.4H15.8M8.2 13H12.2"
        stroke={isMuted ? 'currentColor' : '#fad49e'}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeOpacity={isMuted ? 0.65 : 0.88}
      />
    </svg>
  );
};

/** 分区管理：等距堆叠架构面 */
export const XuanshuPartitionIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[17px] h-[17px]',
  tone = 'subtle',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#cfc4ff" />
            <stop offset="100%" stopColor="#8570e8" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="4" y1="4" x2="20" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#c4b8ff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#7761db" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M12 4.2L20 8.5L12 12.8L4 8.5L12 4.2Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.18 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <path
        d="M4.6 12.6L12 16.5L19.4 12.6"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.82"
      />
      <path
        d="M4.6 16.4L12 20.2L19.4 16.4"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeOpacity="0.52"
      />
    </svg>
  );
};

/** 启动器·工作流组合：精工四象限分屏工作区 */
export const XuanshuBundleIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-4 h-4',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#d6cdff" />
            <stop offset="100%" stopColor="#8570ea" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="3" y1="3" x2="21" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#c4b8ff" stopOpacity="0.32" />
            <stop offset="100%" stopColor="#725cd9" stopOpacity="0.12" />
          </linearGradient>
        </defs>
      )}
      <rect
        x="3.6"
        y="3.6"
        width="7.2"
        height="7.2"
        rx="2.1"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.2 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
      <rect
        x="13.2"
        y="3.6"
        width="7.2"
        height="7.2"
        rx="2.1"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 0.7}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeOpacity="0.88"
      />
      <rect
        x="3.6"
        y="13.2"
        width="7.2"
        height="7.2"
        rx="2.1"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 0.7}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeOpacity="0.88"
      />
      <rect
        x="13.2"
        y="13.2"
        width="7.2"
        height="7.2"
        rx="2.1"
        fill={isMuted ? 'currentColor' : '#c8bdff'}
        fillOpacity={isMuted ? 0.28 : 0.28}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
    </svg>
  );
};

/** 启动器·应用程序：精工棱核应用体 */
export const XuanshuAppIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[19px] h-[19px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#9cd3ff" />
            <stop offset="100%" stopColor="#3e8ee2" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="4" y1="3" x2="20" y2="21" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#7cc4ff" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#2e7cd0" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      )}
      <path
        d="M12 3.5C17.3 3.5 20.5 5.2 20.5 12C20.5 18.8 17.3 20.5 12 20.5C6.7 20.5 3.5 18.8 3.5 12C3.5 5.2 6.7 3.5 12 3.5Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
      <path
        d="M12 7.4L16 12L12 16.6L8 12L12 7.4Z"
        fill={isMuted ? 'currentColor' : '#8fd0ff'}
        fillOpacity={isMuted ? 0.25 : 0.34}
        stroke={isMuted ? 'currentColor' : '#b2deff'}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** 启动器·脚本指令：精工终端棱窗 */
export const XuanshuScriptIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[19px] h-[19px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#d2c7ff" />
            <stop offset="100%" stopColor="#806be6" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#baaaff" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#6c56d4" stopOpacity="0.09" />
          </linearGradient>
        </defs>
      )}
      <rect
        x="3.4"
        y="4.4"
        width="17.2"
        height="15.2"
        rx="3.4"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
      <path
        d="M7.6 9.6L10.6 12.1L7.6 14.6"
        stroke={isMuted ? 'currentColor' : '#dfd8ff'}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.6 14.6H16.4"
        stroke={isMuted ? 'currentColor' : '#c0b2ff'}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
};

/** 启动器·网页直达：精工星环经纬球 */
export const XuanshuUrlIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[19px] h-[19px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#8fe8bc" />
            <stop offset="100%" stopColor="#35a36e" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="4" y1="4" x2="20" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6fdca5" stopOpacity="0.26" />
            <stop offset="100%" stopColor="#288d5b" stopOpacity="0.08" />
          </linearGradient>
        </defs>
      )}
      <circle
        cx="12"
        cy="12"
        r="8.2"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
      <ellipse
        cx="12"
        cy="12"
        rx="3.7"
        ry="8.2"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.35"
        strokeOpacity="0.82"
      />
      <path
        d="M4.3 12H19.7"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.35"
        strokeOpacity="0.72"
      />
    </svg>
  );
};

/** 启动器·文件夹目录：精工双层叠片目录 */
export const XuanshuFolderIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[19px] h-[19px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="3" y1="5" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#fbd39b" />
            <stop offset="55%" stopColor="#efa245" />
            <stop offset="100%" stopColor="#c9781f" />
          </linearGradient>
          <linearGradient id={fillGrad} x1="3" y1="7" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#f8c279" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#c4741d" stopOpacity="0.1" />
          </linearGradient>
        </defs>
      )}
      {/* 背面页签 */}
      <path
        d="M3.6 7.4C3.6 6.07 4.67 5 6 5H9.4C10.1 5 10.75 5.32 11.18 5.87L12.35 7.4H18C19.33 7.4 20.4 8.47 20.4 9.8V16.6C20.4 17.93 19.33 19 18 19H6C4.67 19 3.6 17.93 3.6 16.6V7.4Z"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.16 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* 前片柔和折光脊线 */}
      <path
        d="M3.8 10.2H20.2"
        stroke={isMuted ? 'currentColor' : '#fde0b4'}
        strokeWidth="1.2"
        strokeOpacity={isMuted ? 0.35 : 0.45}
      />
    </svg>
  );
};

/** 多栏阅览：双屏精密对照框与光标对齐轴 */
export const XuanshuCompareIcon: React.FC<XuanshuIconProps> = ({
  className = 'w-[18px] h-[18px]',
  tone = 'accent',
}) => {
  const uid = useId();
  const strokeGrad = `${uid}-stroke`;
  const fillGrad = `${uid}-fill`;
  const isMuted = tone === 'muted';
  const isSubtle = tone === 'subtle';

  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      {!isMuted && (
        <defs>
          <linearGradient id={strokeGrad} x1="3" y1="4" x2="21" y2="20" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor={isSubtle ? '#7dd3fc' : '#93c5fd'} />
            <stop offset="55%" stopColor={isSubtle ? '#38bdf8' : '#3b82f6'} />
            <stop offset="100%" stopColor={isSubtle ? '#0284c7' : '#2563eb'} />
          </linearGradient>
          <linearGradient id={fillGrad} x1="4" y1="5" x2="20" y2="19" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity={isSubtle ? 0.22 : 0.34} />
            <stop offset="100%" stopColor="#2563eb" stopOpacity={isSubtle ? 0.08 : 0.14} />
          </linearGradient>
        </defs>
      )}
      <rect
        x="3.4"
        y="4.4"
        width="17.2"
        height="15.2"
        rx="3.2"
        fill={isMuted ? 'currentColor' : `url(#${fillGrad})`}
        fillOpacity={isMuted ? 0.14 : 1}
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.5"
      />
      <path
        d="M12 5.2V18.8"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.4"
        strokeOpacity={isMuted ? 0.55 : 0.85}
      />
      <path
        d="M6.2 9.2H9.6M6.2 12.2H9.6M6.2 15.2H8.8M14.4 9.2H17.8M14.4 12.2H17.8M14.4 15.2H17.0"
        stroke={isMuted ? 'currentColor' : `url(#${strokeGrad})`}
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeOpacity={isMuted ? 0.68 : 0.92}
      />
    </svg>
  );
};

/** 统一主模块图标分发器（SSOT） */
export const XuanshuModuleIcon: React.FC<XuanshuIconProps & { moduleId: ModuleId }> = ({
  moduleId,
  tone = 'accent',
  className = 'w-[18px] h-[18px]',
}) => {
  switch (moduleId) {
    case 'launcher':
      return <XuanshuLauncherIcon tone={tone} className={className} />;
    case 'tasks':
      return <XuanshuTasksIcon tone={tone} className={className} />;
    case 'mindmap':
      return <XuanshuMindMapIcon tone={tone} className={className} />;
    case 'docs':
      return <XuanshuDocsIcon tone={tone} className={className} />;
    case 'compare':
      return <XuanshuCompareIcon tone={tone} className={className} />;
    default:
      return <XuanshuLauncherIcon tone={tone} className={className} />;
  }
};
