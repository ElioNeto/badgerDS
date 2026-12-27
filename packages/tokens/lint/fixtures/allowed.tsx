// A line comment: color: red; #fff; rgb(0 0 0)
export const red = 1;
export const label = 'red';
export const message = "The red button, and the blue one";
export class Counter {
  #add = 1;
  #bad() {
    return this.#add;
  }
  read() {
    return this.#bad();
  }
}
export const style = { color: 'var(--color-text-primary)', background: 'Canvas', outline: '2px solid Highlight' };
export const link = <a href="#fee">anchor</a>;
export const icon = <svg fill="none" stroke="currentColor" />;
export const find = () => document.querySelector('#add');
export const mix = 'color-mix(in srgb, var(--a) 40%, var(--b))';
export const entity = '&#123; and a URL http://example.test/path';
export const variant = { name: 'red', kind: 'danger' };
