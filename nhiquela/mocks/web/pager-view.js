import React, { forwardRef, useImperativeHandle, useState } from 'react';
import { View } from 'react-native';

const PagerView = forwardRef(({ children, initialPage = 0, onPageSelected, style }, ref) => {
  const pages = React.Children.toArray(children);
  const [page, setPageState] = useState(initialPage);

  const selectPage = (index) => {
    const safeIndex = Math.max(0, Math.min(pages.length - 1, index));
    setPageState(safeIndex);
    if (typeof onPageSelected === 'function') {
      onPageSelected({ nativeEvent: { position: safeIndex } });
    }
  };

  useImperativeHandle(ref, () => ({
    setPage: selectPage,
    setPageWithoutAnimation: selectPage,
  }));

  return <View style={[{ flex: 1 }, style]}>{pages[page] ?? null}</View>;
});

export default PagerView;
