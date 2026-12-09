import { CategoryType } from '../../entities/category.entity';

export interface PresetCategoryDef {
  name: string;
  type: CategoryType;
  icon: string;
  color: string;
}

/**
 * 系统默认收支分类清单（20 支出 + 8 收入），用于新用户初始化及老用户幂等补齐
 */
export const DEFAULT_CATEGORIES: PresetCategoryDef[] = [
  // 支出分类（20 个）
  { name: '餐饮美食', type: 'EXPENSE', icon: '🍜', color: '#FF7A59' },
  { name: '零食奶茶', type: 'EXPENSE', icon: '🧋', color: '#F97316' },
  { name: '买菜生鲜', type: 'EXPENSE', icon: '🥬', color: '#22C55E' },
  { name: '日常购物', type: 'EXPENSE', icon: '🛍️', color: '#EC4899' },
  { name: '交通出行', type: 'EXPENSE', icon: '🚇', color: '#3B82F6' },
  { name: '房租住宿', type: 'EXPENSE', icon: '🏠', color: '#6366F1' },
  { name: '水电物业', type: 'EXPENSE', icon: '💡', color: '#0284C7' },
  { name: '通讯网费', type: 'EXPENSE', icon: '📱', color: '#0EA5E9' },
  { name: '会员订阅', type: 'EXPENSE', icon: '👑', color: '#D97706' },
  { name: '服饰美妆', type: 'EXPENSE', icon: '👗', color: '#F43F5E' },
  { name: '美容护肤', type: 'EXPENSE', icon: '🧴', color: '#FB7185' },
  { name: '休闲娱乐', type: 'EXPENSE', icon: '🎮', color: '#8B5CF6' },
  { name: '恋爱礼物', type: 'EXPENSE', icon: '🎁', color: '#E11D48' },
  { name: '旅行度假', type: 'EXPENSE', icon: '✈️', color: '#06B6D4' },
  { name: '运动健身', type: 'EXPENSE', icon: '🏃', color: '#10B981' },
  { name: '医疗健康', type: 'EXPENSE', icon: '💊', color: '#14B8A6' },
  { name: '学习进修', type: 'EXPENSE', icon: '📚', color: '#4F46E5' },
  { name: '数码居家', type: 'EXPENSE', icon: '💻', color: '#64748B' },
  { name: '宠物花销', type: 'EXPENSE', icon: '🐾', color: '#A855F7' },
  { name: '人情红包', type: 'EXPENSE', icon: '🧧', color: '#EF4444' },
  // 收入分类（8 个）
  { name: '工资薪水', type: 'INCOME', icon: '💰', color: '#10B981' },
  { name: '奖金补贴', type: 'INCOME', icon: '🏆', color: '#F59E0B' },
  { name: '兼职副业', type: 'INCOME', icon: '💼', color: '#3B82F6' },
  { name: '理财收益', type: 'INCOME', icon: '📈', color: '#06B6D4' },
  { name: '红包转入', type: 'INCOME', icon: '🧧', color: '#F43F5E' },
  { name: '报销入账', type: 'INCOME', icon: '🧾', color: '#8B5CF6' },
  { name: '闲置变现', type: 'INCOME', icon: '♻️', color: '#14B8A6' },
  { name: '其他收入', type: 'INCOME', icon: '✨', color: '#6366F1' },
];
