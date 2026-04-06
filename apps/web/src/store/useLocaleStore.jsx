import zhCN from 'antd/locale/zh_CN';
import enUS from 'antd/locale/en_US';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import dayjs from 'dayjs';

const localeMap = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

export const useLocaleStore = create(
  // 使用本地持久化能力保存语言设置，刷新后仍保留当前语言
  persist(
    (set) => ({
      // 默认使用中文
      locale: 'zh-CN',
      antdLocale: zhCN,

      changeLocale: (newLocale) => {
        // 同步日期库语言，保证日期组件与文案一致
        dayjs.locale(newLocale === 'zh-CN' ? 'zh-cn' : 'en');

        set({
          locale: newLocale,
          antdLocale: localeMap[newLocale],
        });
      },
    }),
    { name: 'app-locale' }
  )
);
