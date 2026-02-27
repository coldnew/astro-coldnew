import { FrameworkProvider } from 'fumadocs-core/framework';
import { HomeLayout } from 'fumadocs-ui/layouts/home';
import { RootProvider } from 'fumadocs-ui/provider/base';
import type { ReactNode } from 'react';
import { PagefindSearchDialog } from './PagefindSearch';

interface HomeLayoutWrapperProps {
  children: ReactNode;
  pathname: string;
  params?: Record<string, string | string[]>;
}

export function HomeLayoutWrapper({
  children,
  pathname,
  params = {},
}: HomeLayoutWrapperProps) {
  return (
    <FrameworkProvider
      usePathname={() => pathname}
      useParams={() => params}
      useRouter={() => ({
        push(path) {
          window.location.href = path;
        },
        refresh() {
          window.location.reload();
        },
      })}
    >
      <RootProvider
        theme={{
          defaultTheme: 'light',
          enabled: true,
        }}
        search={{
          SearchDialog: PagefindSearchDialog,
        }}
      >
        <HomeLayout
          nav={{
            title: "coldnew's blog",
          }}
          links={[
            {
              text: 'Home',
              url: '/',
            },
            {
              text: 'Blog',
              url: '/blog',
            },
            {
              text: 'About',
              url: '/about',
            },
          ]}
        >
          {children}
        </HomeLayout>
      </RootProvider>
    </FrameworkProvider>
  );
}
