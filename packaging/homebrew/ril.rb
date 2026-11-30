class Ril < Formula
  desc "Seatbelt for AI coding agents: checks every tool call against plain-English laws"
  homepage "https://github.com/retvest/RIL"
  version "0.4.4"
  license :cannot_represent

  on_macos do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-apple-darwin.tar.gz"
      sha256 "92f9eba10c5d13d10ffe568c503bafd4e49f63f13eda9a20f675e875a98c3346"
    end
  end

  on_linux do
    on_arm do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-aarch64-unknown-linux-gnu.tar.gz"
      sha256 "c2857734a2f7fd45858c15d9f037f06ff79954b1de13b45abdaeeb16cf4fe98a"
    end
    on_intel do
      url "https://github.com/retvest/RIL/releases/download/v#{version}/ril-#{version}-x86_64-unknown-linux-gnu.tar.gz"
      sha256 "dd2e57d0f01d381abc530e7e7c312ce95ae05cb17ad280a22e2bd692a6d0593a"
    end
  end

  def install
    bin.install "ril"
  end

  def caveats
    <<~EOS
      Turn the seatbelt on in a project:
        cd your-project && ril seatbelt install --agent claude-code
    EOS
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/ril --version")
  end
end
