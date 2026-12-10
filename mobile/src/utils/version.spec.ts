import { APP_VERSION, compareSemver } from './version';

describe('version utils (版本读取与语义化比较)', () => {
  it('应正确从 app.json 读取当前应用版本号', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });

  it('compareSemver 应准确比较不同版本号及 v 前缀', () => {
    expect(compareSemver('1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('v1.10.0', '1.2.0')).toBe(1);
    expect(compareSemver('1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', 'v1.0.2')).toBe(-1);
    expect(compareSemver('2.0', '1.9.9')).toBe(1);
  });
});
