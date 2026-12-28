import * as React from "react";

export function LocalizedLink({ to, language, ...props }: {
  [x: string]: any;
  to: any;
  language: any;
}): JSX.Element;
export function localizedPath({ defaultLang, prefixDefault, locale, path }: {
  defaultLang: any;
  prefixDefault: any;
  locale: any;
  path: any;
}): any;
export function useLocalization(): {
  locale: string;
  defaultLang: any;
  prefixDefault: any;
  config: any;
  localizedPath: typeof localizedPath;
};

