/*
 * The slide renderer: draws a slide from the model (`EditableElement`s) and stand-in pictures of
 * what it does not draw – in the editor and Prüfen (`SlideCompositor` in apps/web) and, without
 * the app, in the server's Chrome (`./standalone`). Data comes in as props: nothing here knows the
 * API, queries, the editing context or the page around it.
 */
export * from './css';
export * from './fonts';
export * from './workspace-fonts';
export * from './grow';
export * from './gradient';
export * from './picture-aspect';
export * from './text';
export * from './tilt-math';
export * from './render';
export * from './ElementView';
export * from './RasterItem';
export * from './SlideGround';
export * from './StaticSlide';
