/** P2A「世界一角」公开试玩版：应用/内容版本升级，P1 存档结构兼容保留。
 * 存档结构仍为 v1 信封内附加 `world.p2a`；正式 v2 schema 与迁移链不在本公测版内。 */
export const APP_VERSION = '0.2.0';
export const CONTENT_VERSION = 'p2a-1.0.0';
/** P2A 可玩层使用 v1 信封 + 附加 p2a 状态；schema 升 v2 属于后续正式化工作。 */
export const SCHEMA_VERSION = 1;
export const FORMAT_VERSION = 1;
/** 公测版仍允许读取/导入 P1 旧内容版本；读入后由会话补齐 P2A 状态，下一次保存写入 p2a 版本。 */
export const LEGACY_CONTENT_VERSIONS = ['p1-1.0.0'];
export const APP_TITLE = '大道长生';
export const APP_SUBTITLE = '玄洲 · 太虚历一千零二十四年';
