---
title: 闭包不是魔法：从执行上下文说起
slug: closure-from-execution-context
summary: 把闭包还原成"函数记住了它出生的地方"这一件事。从执行上下文和词法环境讲起，顺带解释循环里的经典坑，以及为什么它同时是模块化与内存泄漏的来源。
categories:
  - 技术
tags:
  - JavaScript
  - 语言原理
series: 深入 JavaScript
seriesOrder: 1
publishedAt: 2026-12-14
featured: true
---

第一次听说闭包，是在一道面试题里：

```js
for (var i = 0; i < 3; i++) {
  setTimeout(() => console.log(i));
}
// 输出 3 3 3，不是 0 1 2
```

答案我背下来了，原因过了半年才真正想明白。这篇把中间那半年补上。

## 函数被调用时，到底发生了什么

每次调用一个函数，引擎会为它准备一个**执行上下文**（Execution Context），里面有三样东西：变量环境、词法环境、`this` 绑定。函数执行完，这个上下文通常就被回收了。

但闭包打破了这个"通常"。

```js
function makeCounter() {
  let count = 0;
  return function increment() {
    count += 1;
    return count;
  };
}

const counter = makeCounter();
counter(); // 1
counter(); // 2
```

`makeCounter()` 已经返回了，它的执行上下文按理说应该被回收，但 `count` 还在。原因是返回的那个函数**持有一个对创建它的词法环境的引用**。

也就是说，闭包不是一个语言特性，而是作用域链的必然结果：函数对象活着，它引用的环境就活着。

:::note
规范里没有"闭包"这个类型。它是"函数 + 它能访问的词法环境"这个组合的俗称。理解这一点之后，很多"闭包魔法"就变成了普通的作用域问题。
:::

## 词法作用域决定了它记哪里

关键在"词法"两个字：作用域由**代码写在哪里**决定，而不是由**谁调用了它**决定。

```js
const x = 'outer';

function printX() {
  console.log(x); // 永远是 outer
}

function callInOtherScope() {
  const x = 'inner';
  printX(); // 这里调用，看到的仍然是 outer
}
```

`printX` 定义在全局，它的词法环境就是全局。调用点在哪，与它能看到什么无关。

这也解释了循环的坑：`var` 声明的 `i` 属于函数作用域，三个箭头函数共享**同一个** `i`；而 `let` 在每次迭代都会创建一个新的绑定，所以每个回调拿到的是各自的那一份。

| 声明方式 | 每次迭代是否新绑定 | 回调里看到的值 |
| --- | --- | --- |
| `var` | 否，函数级共享 | 循环结束后的最终值 |
| `let` | 是，块级新绑定 | 当次迭代的值 |

## 一个能算清楚的例子

闭包的状态是真实的、可累加的。如果写成数学形式，`makeCounter` 相当于返回了一个函数 $f_n$，满足

$$
f_0 = 1,\qquad f_{n} = f_{n-1} + 1
$$

每次调用都在同一个词法环境上做一次自增，而不是重新初始化 —— "记忆"就是这么来的。

## 它为什么会泄漏

反过来看，闭包让环境"活着"，那它也会让环境"死不掉"。下面这段代码里，被闭包捕获的大数组会一直留在内存中：

```js
function createHandler() {
  const hugeData = new Array(1e6).fill('x'); // 约 8MB
  return function onClick() {
    // 其实只用到 length，但整个 hugeData 都被捕获了
    return hugeData.length;
  };
}

const handler = createHandler();
```

现代引擎会做逃逸分析，可能把没用到的变量裁掉，但**不能依赖它**。可靠的写法是：不要在闭包里捕获超出需要的引用。

:::warn
在长生命周期的回调（事件监听、定时器、缓存）里捕获 DOM 节点或大对象，是前端最常见的内存泄漏来源之一。判据很简单：这个闭包活得比这个变量需要的更久吗？
:::

## 顺带说说模块化

闭包最实用的副产品是**私有状态**。在 `import/export` 成为标准之前，前端靠 IIFE 模拟模块：

```js
const Counter = (function () {
  let count = 0; // 外部无法直接访问
  return {
    inc: () => ++count,
    value: () => count,
  };
})();
```

现在有 ES Module 了，`let` 写在模块顶层默认就是模块私有的。但理解 IIFE 这套写法仍然有用 —— 你会在很多老库的源码里看到它。

## 三句话小结

- 闭包 = 函数 + 它出生时的词法环境的引用，不是魔法。
- 作用域由书写位置决定，与调用位置无关；`let` 每次迭代新绑定，`var` 不会。
- 它让状态得以保留，代价是状态无法被回收 —— 捕获得越少，麻烦越少。
