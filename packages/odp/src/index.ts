export {
  OdpDocument,
  isPackagePath,
  type OdpImage,
  type OdpDesign,
  type OdpMasterPage,
  placedBox,
} from './document';
export { OdpError } from './errors';
export { mergeSlide, renameStyles, sameSlide } from './merge';
export { ODP_MIME, OTP_MIME, isOdpBytes } from './archive';
export { drawnPicture, imageSize, stretchedSvg } from './image-size';
export { readCredit, writeCredit } from './credit';
export { blankOdp } from './blank';
export { revertChange } from './revert';
