import React from "react";
import { createInterceptor } from "@orderly.network/plugin-core";
import type { OrderlySDK } from "@orderly.network/plugin-core";
import { LocaleProvider } from "./i18n";
import { OrderlyOpenChat } from "./OrderlyOpenChat";
import type { OrderlyPluginOptions } from "./types/plugin";

export function registerOrderlyPlugin(_options: OrderlyPluginOptions = {}) {
  return (SDK: OrderlySDK) => {
    SDK.registerPlugin({
      id: "orderly-open-chat",
      name: "Orderly Open Chat",
      version: "0.0.1",
      orderlyVersion: ">=3.0.0",
      interceptors: [
        createInterceptor("Trading.Layout.Desktop", (Original, props) => (
          <>
            <Original {...props} />
            <LocaleProvider>
              <OrderlyOpenChat />
            </LocaleProvider>
          </>
        )),
      ],
    });
  };
}
