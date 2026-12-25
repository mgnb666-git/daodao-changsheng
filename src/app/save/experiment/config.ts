/**
 * P2A 存档基础设施试验配置（S0）。
 * 默认关闭实验入口；实验构建/测试显式设置 VITE_P2A_SAVE_EXPERIMENT=1。
 */
export const EXP_DB_NAME = 'daodao_changsheng_p2a_save_exp' as const;

export const P2A_SAVE_EXPERIMENT_ENABLED =
  import.meta.env.VITE_P2A_SAVE_EXPERIMENT === '1';
