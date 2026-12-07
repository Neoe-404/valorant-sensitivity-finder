import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import reactHooks from "eslint-plugin-react-hooks";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // eslint-config-next 16.3.6 用 .default 取 eslint-plugin-react-hooks
    // v7 的导出，但 v7 的 require 结果没有 .default，导致插件注册为
    // undefined、lint 报错“could not find plugin react-hooks”
    //（Step 2 起：与 lockfile 锁定的 7.1.1 实测复现，属既有工具链问题，
    // 非本次改动引入）。这里显式注册一次，后面的配置会覆盖掉那个
    // undefined 注册，恢复 react-hooks/* 规则。
    plugins: { "react-hooks": reactHooks },
    rules: {
      // react-hooks/set-state-in-effect 与“SSR 安全的水合”模式冲突，故保留关闭：
      // localStorage、window 尺寸、matchMedia、URL 查询等客户端数据只能在
      // 挂载 effect 里读取后 setState；改成 useState 懒初始化会在服务端与
      // 客户端首渲染不一致（hydration mismatch）。其余 React 19 编译器风格
      // 规则（refs / purity / immutability / no-deriving-state-in-effects /
      // set-state-in-render）已逐项修复并恢复，见 hooks/useActiveTest、
      // components/aim/AimArena（resetScene）、各测试场景与 DebugPanel。
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/refs": "error",
      "react-hooks/purity": "error",
      "react-hooks/no-deriving-state-in-effects": "error",
      "react-hooks/immutability": "error",
      "react-hooks/set-state-in-render": "error",
    },
  },
  // scripts/ 是本地一次性运维脚本（Step 1 的 Playwright 验证 harness），
  // CommonJS 写法按规范必须用 require，不适用应用代码的 no-require-imports。
  globalIgnores([
    ".next/**",
    ".next-verify/**",
    "node_modules/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "scripts/**",
  ]),
]);
