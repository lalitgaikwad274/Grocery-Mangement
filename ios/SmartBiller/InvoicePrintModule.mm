#import "InvoicePrintModule.h"
#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

static const CGFloat kA4WidthPoints = 595.2;
static const CGFloat kA4HeightPoints = 841.8;

@interface SBInvoiceRenderJob : NSObject <WKNavigationDelegate>
@property (nonatomic, strong) WKWebView *webView;
@property (nonatomic, copy) void (^completion)(NSData * _Nullable pdfData, NSError * _Nullable error);
@property (nonatomic, copy) void (^onCleanup)(SBInvoiceRenderJob *job);
@end

@implementation SBInvoiceRenderJob {
  BOOL _settled;
}

- (void)finishWithData:(NSData *)data error:(NSError *)error
{
  if (_settled) {
    return;
  }
  _settled = YES;

  [self.webView stopLoading];
  self.webView.navigationDelegate = nil;
  [self.webView removeFromSuperview];
  self.webView = nil;

  void (^completionBlock)(NSData *, NSError *) = self.completion;
  void (^cleanupBlock)(SBInvoiceRenderJob *) = self.onCleanup;
  self.completion = nil;
  self.onCleanup = nil;

  if (cleanupBlock) {
    cleanupBlock(self);
  }
  if (completionBlock) {
    completionBlock(data, error);
  }
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation
{
  dispatch_async(dispatch_get_main_queue(), ^{
    if (self->_settled) {
      return;
    }

    CGRect paperRect = CGRectMake(0, 0, kA4WidthPoints, kA4HeightPoints);
    CGRect printableRect = CGRectInset(paperRect, 20.0, 20.0);

    UIPrintPageRenderer *renderer = [[UIPrintPageRenderer alloc] init];
    [renderer setValue:[NSValue valueWithCGRect:paperRect] forKey:@"paperRect"];
    [renderer setValue:[NSValue valueWithCGRect:printableRect] forKey:@"printableRect"];
    [renderer addPrintFormatter:[webView viewPrintFormatter] startingAtPageAtIndex:0];

    NSMutableData *pdfData = [NSMutableData data];
    UIGraphicsBeginPDFContextToData(pdfData, paperRect, nil);
    NSInteger pageCount = MAX(1, renderer.numberOfPages);
    [renderer prepareForDrawingPages:NSMakeRange(0, pageCount)];
    for (NSInteger i = 0; i < pageCount; i++) {
      UIGraphicsBeginPDFPage();
      [renderer drawPageAtIndex:i inRect:paperRect];
    }
    UIGraphicsEndPDFContext();

    [self finishWithData:pdfData error:nil];
  });
}

- (void)webView:(WKWebView *)webView didFailNavigation:(WKNavigation *)navigation withError:(NSError *)error
{
  [self finishWithData:nil error:error];
}

- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation withError:(NSError *)error
{
  [self finishWithData:nil error:error];
}

@end

@implementation InvoicePrintModule {
  NSMutableSet<SBInvoiceRenderJob *> *_activeJobs;
}

RCT_EXPORT_MODULE();

- (instancetype)init
{
  if (self = [super init]) {
    _activeJobs = [NSMutableSet set];
  }
  return self;
}

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (UIWindow *)findActiveWindow
{
  for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
    if (scene.activationState == UISceneActivationStateForegroundActive &&
        [scene isKindOfClass:[UIWindowScene class]]) {
      UIWindowScene *windowScene = (UIWindowScene *)scene;
      for (UIWindow *win in windowScene.windows) {
        if (win.isKeyWindow) {
          return win;
        }
      }
      if (windowScene.windows.count > 0) {
        return windowScene.windows.firstObject;
      }
    }
  }
  return [UIApplication sharedApplication].delegate.window;
}

- (void)renderPdfDataFromHtml:(NSString *)html
                   completion:(void (^)(NSData * _Nullable pdfData, NSError * _Nullable error))completion
{
  dispatch_async(dispatch_get_main_queue(), ^{
    SBInvoiceRenderJob *job = [[SBInvoiceRenderJob alloc] init];
    job.completion = completion;

    __weak InvoicePrintModule *weakSelf = self;
    job.onCleanup = ^(SBInvoiceRenderJob *finishedJob) {
      __strong InvoicePrintModule *strongSelf = weakSelf;
      if (strongSelf) {
        [strongSelf->_activeJobs removeObject:finishedJob];
      }
    };

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    WKWebView *webView = [[WKWebView alloc] initWithFrame:CGRectMake(0, 0, kA4WidthPoints, kA4HeightPoints)
                                            configuration:config];
    webView.navigationDelegate = job;
    webView.userInteractionEnabled = NO;
    webView.alpha = 0.01;
    job.webView = webView;

    UIWindow *activeWindow = [self findActiveWindow];
    if (activeWindow != nil) {
      [activeWindow insertSubview:webView atIndex:0];
    }

    [self->_activeJobs addObject:job];
    [webView loadHTMLString:(html ?: @"") baseURL:nil];
  });
}

- (NSString *)sanitizePdfFileName:(NSString *)fileName
{
  NSRegularExpression *regex = [NSRegularExpression regularExpressionWithPattern:@"[^a-zA-Z0-9._-]"
                                                                         options:0
                                                                           error:nil];
  NSString *raw = fileName ?: @"Invoice";
  NSString *safe = [regex stringByReplacingMatchesInString:raw
                                                   options:0
                                                     range:NSMakeRange(0, raw.length)
                                              withTemplate:@"_"];
  if (safe.length == 0) {
    safe = @"Invoice";
  }
  if (![[safe lowercaseString] hasSuffix:@".pdf"]) {
    safe = [safe stringByAppendingString:@".pdf"];
  }
  return safe;
}

RCT_EXPORT_METHOD(generatePdfFromHtml:(NSString *)html
                  fileName:(NSString *)fileName
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self renderPdfDataFromHtml:html completion:^(NSData *pdfData, NSError *error) {
    if (error != nil || pdfData == nil) {
      reject(@"PDF_ERROR", error.localizedDescription ?: @"Failed to generate PDF", error);
      return;
    }

    NSArray<NSString *> *cacheDirs = NSSearchPathForDirectoriesInDomains(NSCachesDirectory, NSUserDomainMask, YES);
    NSString *cacheDir = cacheDirs.firstObject ?: NSTemporaryDirectory();
    NSString *safeFileName = [self sanitizePdfFileName:fileName];
    NSString *outputPath = [cacheDir stringByAppendingPathComponent:safeFileName];

    NSError *writeError = nil;
    BOOL written = [pdfData writeToFile:outputPath options:NSDataWritingAtomic error:&writeError];
    if (!written) {
      reject(@"PDF_ERROR", writeError.localizedDescription ?: @"Failed to write PDF file", writeError);
      return;
    }

    resolve(outputPath);
  }];
}

RCT_EXPORT_METHOD(printHtml:(NSString *)html
                  jobName:(NSString *)jobName
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  [self renderPdfDataFromHtml:html completion:^(NSData *pdfData, NSError *error) {
    if (error != nil || pdfData == nil) {
      reject(@"PRINT_ERROR", error.localizedDescription ?: @"Failed to prepare invoice for printing", error);
      return;
    }

    dispatch_async(dispatch_get_main_queue(), ^{
      if (![UIPrintInteractionController isPrintingAvailable]) {
        reject(@"PRINT_ERROR", @"Printing is not available on this device", nil);
        return;
      }

      UIPrintInteractionController *controller = [UIPrintInteractionController sharedPrintController];
      UIPrintInfo *printInfo = [UIPrintInfo printInfo];
      printInfo.outputType = UIPrintInfoOutputGeneral;
      printInfo.jobName = jobName.length > 0 ? jobName : @"Invoice";
      controller.printInfo = printInfo;
      controller.printingItem = pdfData;

      void (^completionHandler)(UIPrintInteractionController *, BOOL, NSError *) =
          ^(UIPrintInteractionController *printController, BOOL completed, NSError *printError) {
            if (printError != nil) {
              reject(@"PRINT_ERROR", printError.localizedDescription ?: @"Failed to print invoice", printError);
            } else {
              resolve(@(completed));
            }
          };

      if ([UIDevice currentDevice].userInterfaceIdiom == UIUserInterfaceIdiomPad) {
        UIWindow *activeWindow = [self findActiveWindow];
        UIView *hostView = activeWindow.rootViewController.view ?: activeWindow;
        CGRect rect = hostView ? CGRectMake(CGRectGetMidX(hostView.bounds), CGRectGetMidY(hostView.bounds), 1, 1) : CGRectZero;
        [controller presentFromRect:rect inView:hostView animated:YES completionHandler:completionHandler];
      } else {
        [controller presentAnimated:YES completionHandler:completionHandler];
      }
    });
  }];
}

@end
