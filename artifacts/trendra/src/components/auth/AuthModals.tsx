import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/hooks/use-auth";
import { useLogin, useSignup } from "@workspace/api-client-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormField, FormItem, FormMessage } from "@/components/ui/form";
import { useToast } from "@/hooks/use-toast";

const authSchema = z.object({
  email: z.string().email("Invalid intelligence credentials"),
  password: z.string().min(6, "Passcode must be at least 6 characters"),
});

type AuthFormValues = z.infer<typeof authSchema>;

export function AuthModals() {
  const { loginModalOpen, signupModalOpen, setLoginModalOpen, setSignupModalOpen, setToken } = useAuthStore();
  const { toast } = useToast();

  const loginForm = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: "", password: "" },
  });

  const signupForm = useForm<AuthFormValues>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: "", password: "" },
  });

  const loginMutation = useLogin({
    mutation: {
      onSuccess: (data) => {
        setToken(data.token);
        setLoginModalOpen(false);
        toast({
          title: "Access Granted",
          description: "Welcome to Trendra Command Center.",
          className: "bg-primary/10 border-primary text-primary",
        });
        loginForm.reset();
      },
      onError: (error) => {
        toast({
          title: "Access Denied",
          description: error.error || "Invalid credentials provided.",
          variant: "destructive",
        });
      }
    }
  });

  const signupMutation = useSignup({
    mutation: {
      onSuccess: (data) => {
        setToken(data.token);
        setSignupModalOpen(false);
        toast({
          title: "Clearance Authorized",
          description: "New agent profile created successfully.",
          className: "bg-primary/10 border-primary text-primary",
        });
        signupForm.reset();
      },
      onError: (error) => {
        toast({
          title: "Authorization Failed",
          description: error.error || "Unable to create profile.",
          variant: "destructive",
        });
      }
    }
  });

  const onLoginSubmit = (data: AuthFormValues) => {
    loginMutation.mutate({ data });
  };

  const onSignupSubmit = (data: AuthFormValues) => {
    signupMutation.mutate({ data });
  };

  return (
    <>
      {/* Login Modal */}
      <Dialog open={loginModalOpen} onOpenChange={setLoginModalOpen}>
        <DialogContent className="sm:max-w-[400px] border-primary/20 bg-background/95 backdrop-blur-xl shadow-[0_0_50px_rgba(0,0,0,0.5)]">
          <DialogHeader>
            <DialogTitle className="font-mono text-2xl tracking-widest text-primary flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              SYSTEM_LOGIN
            </DialogTitle>
            <DialogDescription className="font-mono text-xs uppercase tracking-wider text-muted-foreground pt-2 border-t border-white/5">
              Enter credentials to access the intelligence network
            </DialogDescription>
          </DialogHeader>

          <Form {...loginForm}>
            <form onSubmit={loginForm.handleSubmit(onLoginSubmit)} className="space-y-4 pt-4">
              <FormField
                control={loginForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Agent ID [Email]</Label>
                    <FormControl>
                      <Input 
                        placeholder="agent@trendra.net" 
                        {...field} 
                        className="bg-black/50 border-white/10 font-mono focus-visible:ring-primary/50 focus-visible:border-primary/50"
                      />
                    </FormControl>
                    <FormMessage className="font-mono text-xs" />
                  </FormItem>
                )}
              />
              <FormField
                control={loginForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Security Passcode</Label>
                    <FormControl>
                      <Input 
                        type="password" 
                        placeholder="••••••••" 
                        {...field} 
                        className="bg-black/50 border-white/10 font-mono tracking-widest focus-visible:ring-primary/50 focus-visible:border-primary/50"
                      />
                    </FormControl>
                    <FormMessage className="font-mono text-xs" />
                  </FormItem>
                )}
              />
              
              <div className="pt-4 flex flex-col gap-3">
                <Button 
                  type="submit" 
                  disabled={loginMutation.isPending}
                  className="w-full font-mono font-bold tracking-widest bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {loginMutation.isPending ? "AUTHENTICATING..." : "INITIATE SEQUENCE"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setSignupModalOpen(true)}
                  className="font-mono text-xs text-muted-foreground hover:text-primary"
                >
                  REQUEST CLEARANCE (SIGN UP)
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Signup Modal */}
      <Dialog open={signupModalOpen} onOpenChange={setSignupModalOpen}>
        <DialogContent className="sm:max-w-[400px] border-primary/20 bg-background/95 backdrop-blur-xl shadow-[0_0_50px_rgba(0,0,0,0.5)]">
          <DialogHeader>
            <DialogTitle className="font-mono text-2xl tracking-widest text-primary flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              NEW_CLEARANCE
            </DialogTitle>
            <DialogDescription className="font-mono text-xs uppercase tracking-wider text-muted-foreground pt-2 border-t border-white/5">
              Establish new agent credentials for network access
            </DialogDescription>
          </DialogHeader>

          <Form {...signupForm}>
            <form onSubmit={signupForm.handleSubmit(onSignupSubmit)} className="space-y-4 pt-4">
              <FormField
                control={signupForm.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Assigned Agent ID [Email]</Label>
                    <FormControl>
                      <Input 
                        placeholder="agent@trendra.net" 
                        {...field} 
                        className="bg-black/50 border-white/10 font-mono focus-visible:ring-primary/50 focus-visible:border-primary/50"
                      />
                    </FormControl>
                    <FormMessage className="font-mono text-xs" />
                  </FormItem>
                )}
              />
              <FormField
                control={signupForm.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <Label className="font-mono text-xs text-muted-foreground uppercase tracking-wider">Establish Passcode</Label>
                    <FormControl>
                      <Input 
                        type="password" 
                        placeholder="••••••••" 
                        {...field} 
                        className="bg-black/50 border-white/10 font-mono tracking-widest focus-visible:ring-primary/50 focus-visible:border-primary/50"
                      />
                    </FormControl>
                    <FormMessage className="font-mono text-xs" />
                  </FormItem>
                )}
              />
              
              <div className="pt-4 flex flex-col gap-3">
                <Button 
                  type="submit" 
                  disabled={signupMutation.isPending}
                  className="w-full font-mono font-bold tracking-widest bg-primary text-primary-foreground hover:bg-primary/90"
                >
                  {signupMutation.isPending ? "GENERATING PROFILE..." : "AUTHORIZE CLEARANCE"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setLoginModalOpen(true)}
                  className="font-mono text-xs text-muted-foreground hover:text-primary"
                >
                  EXISTING AGENT? (LOGIN)
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>
    </>
  );
}